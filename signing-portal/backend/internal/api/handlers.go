package api

import (
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"adesify-signing-portal/internal/adesify"
	"adesify-signing-portal/internal/config"
	"adesify-signing-portal/internal/db"
	"adesify-signing-portal/internal/pki"
	"adesify-signing-portal/internal/workflow"
)

type Server struct {
	cfg    config.Config
	store  *db.Store
	client *adesify.Client
	svc    *workflow.Service
}

func NewServer(cfg config.Config, store *db.Store, client *adesify.Client, svc *workflow.Service) *Server {
	return &Server{
		cfg:    cfg,
		store:  store,
		client: client,
		svc:    svc,
	}
}

func (s *Server) Routes() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/health", s.handleHealth)
	mux.HandleFunc("GET /api/signers", s.handleListSigners)
	mux.HandleFunc("GET /api/dashboard", s.handleDashboard)

	mux.HandleFunc("POST /api/envelopes", s.handleCreateEnvelope)
	mux.HandleFunc("GET /api/envelopes/{id}", s.handleGetEnvelope)
	mux.HandleFunc("PATCH /api/envelopes/{id}", s.handleUpdateEnvelope)
	mux.HandleFunc("DELETE /api/envelopes/{id}", s.handleDeleteEnvelope)

	mux.HandleFunc("POST /api/envelopes/{id}/documents", s.handleUploadDocument)
	mux.HandleFunc("PATCH /api/envelopes/{id}/documents/{docId}", s.handleUpdateDocumentPasswords)
	mux.HandleFunc("DELETE /api/envelopes/{id}/documents/{docId}", s.handleDeleteDocument)
	mux.HandleFunc("GET /api/envelopes/{id}/documents/{docId}/pdf", s.handleDownloadDocumentPDF)
	mux.HandleFunc("GET /api/envelopes/{id}/documents/{docId}/viewer-auth", s.handleViewerPassword)
	mux.HandleFunc("POST /api/envelopes/{id}/documents/{docId}/verify", s.handleVerifyDocument)

	mux.HandleFunc("PUT /api/envelopes/{id}/signers", s.handleSetSigners)
	mux.HandleFunc("PUT /api/envelopes/{id}/fields", s.handleSetFields)
	mux.HandleFunc("POST /api/envelopes/{id}/prepare", s.handlePrepare)
	mux.HandleFunc("POST /api/envelopes/{id}/signers/{signerId}/sign", s.handleSign)

	mux.HandleFunc("GET /api/envelopes/{id}/coc/pdf", s.handleDownloadCocPDF)
	mux.HandleFunc("POST /api/envelopes/{id}/coc/verify", s.handleVerifyCoc)

	// Internal HTTP GET/PUT file transport endpoints for adesify-pades
	mux.HandleFunc("GET /internal/files/{relPath...}", s.handleInternalFileGet)
	mux.HandleFunc("PUT /internal/files/{relPath...}", s.handleInternalFilePut)

	// Static SPA fallback
	mux.HandleFunc("/", s.handleSPA)

	return withCORS(mux)
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	engData, engCode, engErr := s.client.EngineHealth(r.Context())
	pkiData, pkiCode, pkiErr := s.client.MockPkiHealth(r.Context())

	engReady := engErr == nil && engCode == 200
	if readyVal, ok := engData["ready"].(bool); ok {
		engReady = engReady && readyVal
	}
	pkiUp := pkiErr == nil && pkiCode == 200

	writeJSON(w, http.StatusOK, map[string]any{
		"portal":     "UP",
		"tsaProfile": s.cfg.DefaultTSAProfile,
		"engine": map[string]any{
			"up":     engErr == nil && engCode == 200,
			"ready":  engReady,
			"status": engCode,
			"detail": engData,
			"error":  errString(engErr),
		},
		"mockPki": map[string]any{
			"up":     pkiUp,
			"status": pkiCode,
			"detail": pkiData,
			"error":  errString(pkiErr),
		},
	})
}

func (s *Server) handleListSigners(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"signers": pki.ListSigners(),
	})
}

func (s *Server) handleDashboard(w http.ResponseWriter, r *http.Request) {
	resp, err := s.store.ListDashboard(r.Context())
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) handleCreateEnvelope(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Title string `json:"title"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)

	detail, err := s.svc.CreateEnvelope(r.Context(), body.Title)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusCreated, detail)
}

func (s *Server) handleGetEnvelope(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	detail, err := s.store.GetEnvelopeDetail(r.Context(), id)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			writeErr(w, http.StatusNotFound, errors.New("envelope not found"))
			return
		}
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, detail)
}

func (s *Server) handleUpdateEnvelope(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	var body struct {
		Title string `json:"title"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if strings.TrimSpace(body.Title) == "" {
		writeErr(w, http.StatusBadRequest, errors.New("title is required"))
		return
	}
	if err := s.store.UpdateEnvelopeTitle(r.Context(), id, strings.TrimSpace(body.Title)); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	detail, err := s.store.GetEnvelopeDetail(r.Context(), id)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, detail)
}

func (s *Server) handleDeleteEnvelope(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if err := s.svc.DeleteEnvelope(r.Context(), id); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			writeErr(w, http.StatusNotFound, errors.New("envelope not found"))
			return
		}
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"deleted": true, "id": id})
}

func (s *Server) handleUploadDocument(w http.ResponseWriter, r *http.Request) {
	envID := r.PathValue("id")
	if err := r.ParseMultipartForm(55 << 20); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		writeErr(w, http.StatusBadRequest, errors.New("missing PDF file"))
		return
	}
	defer file.Close()

	sourcePw := r.FormValue("sourcePassword")
	destUserPw := r.FormValue("destUserPassword")
	destOwnerPw := r.FormValue("destOwnerPassword")

	detail, err := s.svc.UploadDocument(r.Context(), envID, header.Filename, file, sourcePw, destUserPw, destOwnerPw)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusCreated, detail)
}

func (s *Server) handleUpdateDocumentPasswords(w http.ResponseWriter, r *http.Request) {
	envID := r.PathValue("id")
	docID := r.PathValue("docId")
	var body struct {
		SourcePassword    string `json:"sourcePassword"`
		DestUserPassword  string `json:"destUserPassword"`
		DestOwnerPassword string `json:"destOwnerPassword"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	detail, err := s.svc.UpdateDocumentPasswords(r.Context(), envID, docID, body.SourcePassword, body.DestUserPassword, body.DestOwnerPassword)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, detail)
}

func (s *Server) handleDeleteDocument(w http.ResponseWriter, r *http.Request) {
	envID := r.PathValue("id")
	docID := r.PathValue("docId")
	detail, err := s.svc.DeleteDocument(r.Context(), envID, docID)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, detail)
}

func (s *Server) handleDownloadDocumentPDF(w http.ResponseWriter, r *http.Request) {
	envID := r.PathValue("id")
	docID := r.PathValue("docId")
	doc, err := s.svc.GetDocumentFile(r.Context(), envID, docID)
	if err != nil {
		writeErr(w, http.StatusNotFound, errors.New("document not found"))
		return
	}
	streamPDF(w, r, doc.CurrentPath, doc.Filename)
}

func (s *Server) handleViewerPassword(w http.ResponseWriter, r *http.Request) {
	envID := r.PathValue("id")
	docID := r.PathValue("docId")
	pw, err := s.svc.GetViewerPassword(r.Context(), envID, docID)
	if err != nil {
		writeErr(w, http.StatusNotFound, errors.New("document not found"))
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"password": pw})
}

func (s *Server) handleSetSigners(w http.ResponseWriter, r *http.Request) {
	envID := r.PathValue("id")
	var body struct {
		Signers     []workflow.SignerInput `json:"signers"`
		StepQuorums map[int]int            `json:"stepQuorums"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	detail, err := s.svc.SetSigners(r.Context(), envID, body.Signers, body.StepQuorums)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, detail)
}

func (s *Server) handleSetFields(w http.ResponseWriter, r *http.Request) {
	envID := r.PathValue("id")
	var body struct {
		Fields []workflow.FieldInput `json:"fields"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	detail, err := s.svc.SetFields(r.Context(), envID, body.Fields)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, detail)
}

func (s *Server) handlePrepare(w http.ResponseWriter, r *http.Request) {
	envID := r.PathValue("id")
	detail, err := s.svc.PrepareEnvelope(r.Context(), envID)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, detail)
}

func (s *Server) handleSign(w http.ResponseWriter, r *http.Request) {
	envID := r.PathValue("id")
	signerID := r.PathValue("signerId")
	var req workflow.SignRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	req.ClientIP = clientIP(r)
	req.UserAgent = r.UserAgent()

	detail, err := s.svc.SignAsSigner(r.Context(), envID, signerID, req)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, detail)
}

func (s *Server) handleVerifyDocument(w http.ResponseWriter, r *http.Request) {
	envID := r.PathValue("id")
	docID := r.PathValue("docId")
	res, err := s.svc.VerifyDocument(r.Context(), envID, docID)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) handleDownloadCocPDF(w http.ResponseWriter, r *http.Request) {
	envID := r.PathValue("id")
	cocPath, filename, err := s.svc.GetCocPath(r.Context(), envID)
	if err != nil {
		writeErr(w, http.StatusNotFound, errors.New("certificate of completion not found"))
		return
	}
	streamPDF(w, r, cocPath, filename)
}

func (s *Server) handleVerifyCoc(w http.ResponseWriter, r *http.Request) {
	envID := r.PathValue("id")
	res, err := s.svc.VerifyCoc(r.Context(), envID)
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) resolveInternalFilePath(relPath string) (string, error) {
	if strings.Contains(relPath, "..") {
		return "", errors.New("invalid file path")
	}
	cleanRel := filepath.Clean(filepath.FromSlash(strings.TrimPrefix(relPath, "/")))
	if cleanRel == "." || strings.HasPrefix(cleanRel, "..") || filepath.IsAbs(cleanRel) {
		return "", errors.New("invalid file path")
	}
	base, err := filepath.Abs(s.cfg.PortalDataDir)
	if err != nil {
		return "", err
	}
	full, err := filepath.Abs(filepath.Join(base, cleanRel))
	if err != nil {
		return "", err
	}
	if full != base && !strings.HasPrefix(full, base+string(filepath.Separator)) {
		return "", errors.New("path escapes portal data directory")
	}
	return full, nil
}

func (s *Server) handleInternalFileGet(w http.ResponseWriter, r *http.Request) {
	fullPath, err := s.resolveInternalFilePath(r.PathValue("relPath"))
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	data, err := os.ReadFile(fullPath)
	if err != nil {
		if os.IsNotExist(err) {
			writeErr(w, http.StatusNotFound, errors.New("file not found"))
			return
		}
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

func (s *Server) handleInternalFilePut(w http.ResponseWriter, r *http.Request) {
	fullPath, err := s.resolveInternalFilePath(r.PathValue("relPath"))
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	data, err := io.ReadAll(io.LimitReader(r.Body, 55<<20))
	if err != nil {
		writeErr(w, http.StatusBadRequest, err)
		return
	}
	if err := os.MkdirAll(filepath.Dir(fullPath), 0o755); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	if err := os.WriteFile(fullPath, data, 0o644); err != nil {
		writeErr(w, http.StatusInternalServerError, err)
		return
	}
	w.WriteHeader(http.StatusOK)
}

func (s *Server) handleSPA(w http.ResponseWriter, r *http.Request) {
	if strings.HasPrefix(r.URL.Path, "/api/") {
		writeErr(w, http.StatusNotFound, errors.New("API route not found"))
		return
	}

	staticDir := s.cfg.StaticDir
	if staticDir == "" {
		http.NotFound(w, r)
		return
	}

	rel := filepath.Clean(strings.TrimPrefix(r.URL.Path, "/"))
	if rel == "." {
		rel = "index.html"
	}
	target := filepath.Join(staticDir, rel)
	if info, err := os.Stat(target); err == nil && !info.IsDir() {
		http.ServeFile(w, r, target)
		return
	}

	indexPath := filepath.Join(staticDir, "index.html")
	if _, err := os.Stat(indexPath); err != nil {
		http.Error(w, "Signing portal frontend not built. Run frontend build or Docker Compose.", http.StatusServiceUnavailable)
		return
	}
	http.ServeFile(w, r, indexPath)
}

func streamPDF(w http.ResponseWriter, r *http.Request, filePath, filename string) {
	data, err := os.ReadFile(filePath)
	if err != nil {
		writeErr(w, http.StatusNotFound, errors.New("PDF file not found on storage"))
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Cache-Control", "no-store")
	if r.URL.Query().Get("download") == "1" {
		w.Header().Set("Content-Disposition", `attachment; filename="`+strings.ReplaceAll(filename, `"`, "")+`"`)
	} else {
		w.Header().Set("Content-Disposition", `inline; filename="`+strings.ReplaceAll(filename, `"`, "")+`"`)
	}
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, code int, err error) {
	writeJSON(w, code, map[string]any{
		"error": err.Error(),
	})
}

func errString(err error) string {
	if err == nil {
		return ""
	}
	return err.Error()
}

func clientIP(r *http.Request) string {
	if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
		return strings.TrimSpace(strings.Split(xff, ",")[0])
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err == nil && host != "" {
		return host
	}
	return r.RemoteAddr
}

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
