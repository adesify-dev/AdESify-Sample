package workflow

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"adesify-signing-portal/internal/adesify"
	"adesify-signing-portal/internal/config"
	"adesify-signing-portal/internal/db"
	"adesify-signing-portal/internal/pki"
	"github.com/google/uuid"
)

const (
	MaxDocumentsPerEnvelope = 3
	MaxSignersPerEnvelope   = 4
)

// Service orchestrates envelope preparation, parallel/sequential signing, B-LTA extension, and CoC sealing.
type Service struct {
	cfg     config.Config
	store   *db.Store
	client  *adesify.Client
	muMap   sync.Mutex
	envLock map[string]*sync.Mutex
}

func NewService(cfg config.Config, store *db.Store, client *adesify.Client) *Service {
	return &Service{
		cfg:     cfg,
		store:   store,
		client:  client,
		envLock: make(map[string]*sync.Mutex),
	}
}

func (s *Service) lockEnvelope(envID string) func() {
	s.muMap.Lock()
	m, ok := s.envLock[envID]
	if !ok {
		m = &sync.Mutex{}
		s.envLock[envID] = m
	}
	s.muMap.Unlock()

	m.Lock()
	return m.Unlock
}

func (s *Service) cleanupEnvelopeLock(envID string) {
	s.muMap.Lock()
	delete(s.envLock, envID)
	s.muMap.Unlock()
}

func (s *Service) CreateEnvelope(ctx context.Context, title string) (*db.EnvelopeDetail, error) {
	title = strings.TrimSpace(title)
	if title == "" {
		title = "Signing Envelope " + time.Now().UTC().Format("2006-01-02 15:04")
	}
	id := "env-" + uuid.NewString()[:8]
	env := db.Envelope{
		ID:         id,
		Title:      title,
		Status:     "DRAFT",
		PadesLevel: "NONE",
	}
	if err := s.store.CreateEnvelope(ctx, env); err != nil {
		return nil, err
	}
	_ = s.store.InsertEvent(ctx, id, "ENVELOPE_CREATED", "Portal User", map[string]any{"title": title})
	return s.store.GetEnvelopeDetail(ctx, id)
}

func (s *Service) UploadDocument(ctx context.Context, envID, filename string, pdfReader io.Reader, sourcePw, destUserPw, destOwnerPw string) (*db.EnvelopeDetail, error) {
	unlock := s.lockEnvelope(envID)
	defer unlock()

	detail, err := s.store.GetEnvelopeDetailInternal(ctx, envID)
	if err != nil {
		return nil, err
	}
	if detail.Status != "DRAFT" {
		return nil, fmt.Errorf("cannot add documents after envelope has been prepared")
	}
	if len(detail.Documents) >= MaxDocumentsPerEnvelope {
		return nil, fmt.Errorf("maximum of %d PDF documents per envelope reached", MaxDocumentsPerEnvelope)
	}

	pdfBytes, err := io.ReadAll(io.LimitReader(pdfReader, 50*1024*1024+1))
	if err != nil {
		return nil, fmt.Errorf("read uploaded PDF: %w", err)
	}
	if len(pdfBytes) == 0 {
		return nil, fmt.Errorf("uploaded PDF is empty")
	}
	if len(pdfBytes) > 50*1024*1024 {
		return nil, fmt.Errorf("PDF exceeds 50MB limit")
	}

	docID := "doc-" + uuid.NewString()[:8]
	docDir := filepath.Join(s.cfg.PortalDataDir, "envelopes", envID, "docs", docID)
	if err := mkdirShared(s.cfg.PortalDataDir, docDir); err != nil {
		return nil, fmt.Errorf("create doc dir: %w", err)
	}
	sourcePath := filepath.ToSlash(filepath.Join(docDir, "v0_source.pdf"))
	if err := os.WriteFile(sourcePath, pdfBytes, 0o666); err != nil {
		return nil, fmt.Errorf("write source PDF: %w", err)
	}
	_ = os.Chmod(sourcePath, 0o666)

	if destUserPw != "" && destOwnerPw == "" {
		destOwnerPw = destUserPw
	}

	cleanName := filepath.Base(strings.TrimSpace(filename))
	if cleanName == "" || cleanName == "." {
		cleanName = docID + ".pdf"
	}

	doc := db.EnvelopeDocument{
		ID:                docID,
		EnvelopeID:        envID,
		DocOrder:          len(detail.Documents) + 1,
		Filename:          cleanName,
		PageCount:         1,
		SourcePassword:    sourcePw,
		DestUserPassword:  destUserPw,
		DestOwnerPassword: destOwnerPw,
		SourcePath:        sourcePath,
		CurrentPath:       sourcePath,
		Revision:          0,
		PadesLevel:        "NONE",
		Sha256Hex:         sha256Hex(pdfBytes),
	}
	if err := s.store.AddDocument(ctx, doc); err != nil {
		return nil, err
	}
	_ = s.store.InsertEvent(ctx, envID, "DOCUMENT_UPLOADED", "Portal User", map[string]any{
		"documentId":        docID,
		"filename":          cleanName,
		"hasSourcePassword": sourcePw != "",
		"hasDestPassword":   destOwnerPw != "" || destUserPw != "",
	})
	return s.store.GetEnvelopeDetail(ctx, envID)
}

func (s *Service) UpdateDocumentPasswords(ctx context.Context, envID, docID, sourcePw, destUserPw, destOwnerPw string) (*db.EnvelopeDetail, error) {
	unlock := s.lockEnvelope(envID)
	defer unlock()

	detail, err := s.store.GetEnvelopeDetailInternal(ctx, envID)
	if err != nil {
		return nil, err
	}
	if detail.Status != "DRAFT" {
		return nil, fmt.Errorf("cannot modify document passwords after preparation")
	}
	if destUserPw != "" && destOwnerPw == "" {
		destOwnerPw = destUserPw
	}
	if err := s.store.UpdateDocumentPasswords(ctx, envID, docID, sourcePw, destUserPw, destOwnerPw); err != nil {
		return nil, err
	}
	return s.store.GetEnvelopeDetail(ctx, envID)
}

func (s *Service) DeleteDocument(ctx context.Context, envID, docID string) (*db.EnvelopeDetail, error) {
	unlock := s.lockEnvelope(envID)
	defer unlock()

	detail, err := s.store.GetEnvelopeDetailInternal(ctx, envID)
	if err != nil {
		return nil, err
	}
	if detail.Status != "DRAFT" {
		return nil, fmt.Errorf("cannot delete document after preparation")
	}
	if err := s.store.DeleteDocument(ctx, envID, docID); err != nil {
		return nil, err
	}
	docDir := filepath.Join(s.cfg.PortalDataDir, "envelopes", envID, "docs", docID)
	_ = os.RemoveAll(docDir)
	return s.store.GetEnvelopeDetail(ctx, envID)
}

type SignerInput struct {
	MockPkiID    string `json:"mockPkiId"`
	SigningOrder int    `json:"signingOrder"`
}

func (s *Service) SetSigners(ctx context.Context, envID string, inputs []SignerInput, stepQuorums map[int]int) (*db.EnvelopeDetail, error) {
	unlock := s.lockEnvelope(envID)
	defer unlock()

	detail, err := s.store.GetEnvelopeDetailInternal(ctx, envID)
	if err != nil {
		return nil, err
	}
	if detail.Status != "DRAFT" {
		return nil, fmt.Errorf("cannot modify signers after preparation")
	}
	if len(inputs) == 0 || len(inputs) > MaxSignersPerEnvelope {
		return nil, fmt.Errorf("select between 1 and %d signers", MaxSignersPerEnvelope)
	}

	seen := map[string]bool{}
	orderCounts := map[int]int{}
	signers := make([]db.EnvelopeSigner, 0, len(inputs))
	for _, in := range inputs {
		if seen[in.MockPkiID] {
			return nil, fmt.Errorf("duplicate signer %q in envelope", in.MockPkiID)
		}
		seen[in.MockPkiID] = true
		prof, ok := pki.GetSigner(in.MockPkiID)
		if !ok {
			return nil, fmt.Errorf("invalid mock-pki signer %q", in.MockPkiID)
		}
		order := in.SigningOrder
		if order < 1 {
			order = 1
		}
		orderCounts[order]++
		signers = append(signers, db.EnvelopeSigner{
			ID:           envID + "-" + prof.ID,
			EnvelopeID:   envID,
			MockPkiID:    prof.ID,
			DisplayName:  prof.DisplayName,
			CertCN:       prof.CertCN,
			KeyType:      prof.KeyType,
			Email:        prof.Email,
			SigningOrder: order,
			Color:        prof.Color,
			Status:       "PENDING",
		})
	}

	normalizedQuorums := map[int]int{}
	for ord, cnt := range orderCounts {
		q := cnt
		if stepQuorums != nil {
			if reqQ, exists := stepQuorums[ord]; exists && reqQ != 0 {
				if reqQ < 1 || reqQ > cnt {
					return nil, fmt.Errorf("quorum for order %d must be between 1 and %d", ord, cnt)
				}
				q = reqQ
			}
		}
		normalizedQuorums[ord] = q
	}

	if err := s.store.ReplaceSigners(ctx, envID, signers, normalizedQuorums); err != nil {
		return nil, err
	}

	// Prune any existing draft fields that no longer match valid non-quorum signers or quorum slots.
	if len(detail.Fields) > 0 {
		validDirectSigners := map[string]bool{}
		for _, sg := range signers {
			if normalizedQuorums[sg.SigningOrder] == orderCounts[sg.SigningOrder] {
				validDirectSigners[sg.ID] = true
			}
		}
		kept := make([]db.DocumentField, 0, len(detail.Fields))
		for _, f := range detail.Fields {
			if f.QuorumOrder > 0 {
				cnt := orderCounts[f.QuorumOrder]
				q := normalizedQuorums[f.QuorumOrder]
				if cnt > 1 && q < cnt && f.SlotIndex >= 1 && f.SlotIndex <= q {
					kept = append(kept, f)
				}
			} else if validDirectSigners[f.SignerID] {
				kept = append(kept, f)
			}
		}
		if len(kept) != len(detail.Fields) {
			if err := s.store.ReplaceFields(ctx, envID, kept); err != nil {
				return nil, err
			}
		}
	}

	return s.store.GetEnvelopeDetail(ctx, envID)
}

type FieldInput struct {
	ID          string          `json:"id,omitempty"`
	DocumentID  string          `json:"documentId"`
	SignerID    string          `json:"signerId,omitempty"`
	QuorumOrder int             `json:"quorumOrder,omitempty"`
	SlotIndex   int             `json:"slotIndex,omitempty"`
	FieldName   string          `json:"fieldName"`
	FieldKind   string          `json:"fieldKind"`
	Page        int             `json:"page"`
	X           float64         `json:"x"`
	Y           float64         `json:"y"`
	Width       float64         `json:"width"`
	Height      float64         `json:"height"`
	Config      json.RawMessage `json:"config,omitempty"`
}

func (s *Service) SetFields(ctx context.Context, envID string, inputs []FieldInput) (*db.EnvelopeDetail, error) {
	unlock := s.lockEnvelope(envID)
	defer unlock()

	detail, err := s.store.GetEnvelopeDetailInternal(ctx, envID)
	if err != nil {
		return nil, err
	}
	if detail.Status != "DRAFT" {
		return nil, fmt.Errorf("cannot modify fields after preparation")
	}

	docMap := map[string]bool{}
	for _, d := range detail.Documents {
		docMap[d.ID] = true
	}
	signerByID := map[string]db.EnvelopeSigner{}
	for _, sg := range detail.Signers {
		signerByID[sg.ID] = sg
	}
	stepByOrder := map[int]db.SigningStep{}
	for _, st := range detail.SigningSteps {
		stepByOrder[st.SigningOrder] = st
	}

	usedNames := map[string]map[string]bool{}
	fields := make([]db.DocumentField, 0, len(inputs))
	for i, in := range inputs {
		if !docMap[in.DocumentID] {
			return nil, fmt.Errorf("field %d references unknown document %q", i+1, in.DocumentID)
		}

		var signerID string
		var quorumOrder, slotIndex int
		if in.QuorumOrder > 0 {
			st, ok := stepByOrder[in.QuorumOrder]
			if !ok || st.QuorumRequired >= st.TotalSigners {
				return nil, fmt.Errorf("field %d references non-quorum order %d", i+1, in.QuorumOrder)
			}
			if in.SlotIndex < 1 || in.SlotIndex > st.QuorumRequired {
				return nil, fmt.Errorf("field %d slotIndex %d out of range 1..%d for order %d", i+1, in.SlotIndex, st.QuorumRequired, in.QuorumOrder)
			}
			quorumOrder = in.QuorumOrder
			slotIndex = in.SlotIndex
		} else {
			sg, ok := signerByID[in.SignerID]
			if !ok {
				return nil, fmt.Errorf("field %d references unknown signer %q", i+1, in.SignerID)
			}
			if st, ok := stepByOrder[sg.SigningOrder]; ok && st.QuorumRequired < st.TotalSigners {
				return nil, fmt.Errorf("field %d must be assigned to a Step %d quorum slot instead of individual signer %s", i+1, sg.SigningOrder, sg.DisplayName)
			}
			signerID = in.SignerID
		}

		name := strings.TrimSpace(in.FieldName)
		if name == "" {
			name = fmt.Sprintf("%s_%d", strings.ToLower(in.FieldKind), i+1)
		}
		if usedNames[in.DocumentID] == nil {
			usedNames[in.DocumentID] = map[string]bool{}
		}
		if usedNames[in.DocumentID][name] {
			name = fmt.Sprintf("%s_%d", name, i+1)
		}
		usedNames[in.DocumentID][name] = true

		pg := in.Page
		if pg < 1 {
			pg = 1
		}
		id := in.ID
		if id == "" {
			id = "fld-" + uuid.NewString()[:8]
		}
		cfg := in.Config
		if len(cfg) == 0 {
			cfg = json.RawMessage("{}")
		}
		fields = append(fields, db.DocumentField{
			ID:          id,
			EnvelopeID:  envID,
			DocumentID:  in.DocumentID,
			SignerID:    signerID,
			QuorumOrder: quorumOrder,
			SlotIndex:   slotIndex,
			FieldName:   name,
			FieldKind:   strings.ToUpper(in.FieldKind),
			Page:        pg,
			X:           in.X,
			Y:           in.Y,
			Width:       in.Width,
			Height:      in.Height,
			ConfigJSON:  cfg,
		})
	}

	if err := s.store.ReplaceFields(ctx, envID, fields); err != nil {
		return nil, err
	}
	return s.store.GetEnvelopeDetail(ctx, envID)
}

func (s *Service) PrepareEnvelope(ctx context.Context, envID string) (*db.EnvelopeDetail, error) {
	unlock := s.lockEnvelope(envID)
	defer unlock()

	detail, err := s.store.GetEnvelopeDetailInternal(ctx, envID)
	if err != nil {
		return nil, err
	}
	if detail.Status != "DRAFT" {
		return nil, fmt.Errorf("envelope is already prepared (status: %s)", detail.Status)
	}
	if len(detail.Documents) == 0 {
		return nil, fmt.Errorf("upload at least 1 PDF document before preparing")
	}
	if len(detail.Signers) == 0 {
		return nil, fmt.Errorf("assign at least 1 signer before preparing")
	}
	if len(detail.Fields) == 0 {
		return nil, fmt.Errorf("place at least 1 field on a document before preparing")
	}

	// Ensure every non-quorum signer, every quorum slot, and every document has at least one signature (raw or CFR Part 21 composite).
	stepByOrder := map[int]db.SigningStep{}
	for _, st := range detail.SigningSteps {
		stepByOrder[st.SigningOrder] = st
	}
	signerHasSig := map[string]bool{}
	slotHasSig := map[[2]int]bool{}
	docHasSig := map[string]bool{}
	for _, f := range detail.Fields {
		if adesify.IsSignatureKind(f.FieldKind) {
			if f.QuorumOrder > 0 {
				slotHasSig[[2]int{f.QuorumOrder, f.SlotIndex}] = true
			} else if f.SignerID != "" {
				signerHasSig[f.SignerID] = true
			}
			docHasSig[f.DocumentID] = true
		}
	}
	for _, sg := range detail.Signers {
		if st, ok := stepByOrder[sg.SigningOrder]; ok && st.QuorumRequired < st.TotalSigners {
			continue
		}
		if !signerHasSig[sg.ID] {
			return nil, fmt.Errorf("signer %s must have at least one Signature or CFR 21 Part 11 Signature field assigned", sg.DisplayName)
		}
	}
	for _, st := range detail.SigningSteps {
		if st.QuorumRequired < st.TotalSigners {
			for slot := 1; slot <= st.QuorumRequired; slot++ {
				if !slotHasSig[[2]int{st.SigningOrder, slot}] {
					return nil, fmt.Errorf("Step %d Quorum Slot %d (of %d) must have at least one Signature or CFR 21 Part 11 Signature field assigned", st.SigningOrder, slot, st.QuorumRequired)
				}
			}
		}
	}
	for _, d := range detail.Documents {
		if !docHasSig[d.ID] {
			return nil, fmt.Errorf("document %q needs at least one signature (or CFR Part 21 signature) field", d.Filename)
		}
	}

	fieldsByDoc := map[string][]db.DocumentField{}
	for _, f := range detail.Fields {
		fieldsByDoc[f.DocumentID] = append(fieldsByDoc[f.DocumentID], f)
	}

	var obsoleteSources []string
	for _, doc := range detail.Documents {
		docFields := fieldsByDoc[doc.ID]
		dtoFields := make([]adesify.FieldDto, 0, len(docFields))
		for _, f := range docFields {
			fdto, err := adesify.BuildPrepareField(f)
			if err != nil {
				return nil, err
			}
			dtoFields = append(dtoFields, fdto)
		}

		destPath := filepath.ToSlash(filepath.Join(s.cfg.PortalDataDir, "envelopes", envID, "docs", doc.ID, "v1_prepared.pdf"))
		var sec *adesify.SecurityDto
		if doc.DestUserPassword != "" || doc.DestOwnerPassword != "" {
			ownerPw := doc.DestOwnerPassword
			if ownerPw == "" {
				ownerPw = doc.DestUserPassword
			}
			sec = &adesify.SecurityDto{
				OwnerPassword: ownerPw,
				UserPassword:  doc.DestUserPassword,
			}
		}

		req := adesify.EnvelopeRequestDto{
			Document: adesify.DocumentConfigDto{
				DocumentID: doc.ID,
				Source: adesify.SourceDto{
					Path:     s.engineRef(doc.SourcePath),
					Password: doc.SourcePassword,
				},
				Destination: adesify.DestinationDto{
					Path:     s.engineRef(destPath),
					Security: sec,
				},
				Fields: dtoFields,
			},
		}

		if _, err := s.client.Prepare(ctx, req); err != nil {
			_ = s.store.InsertEvent(ctx, envID, "PREPARE_FAILED", "Portal Engine", map[string]any{
				"documentId": doc.ID,
				"error":      err.Error(),
			})
			return nil, fmt.Errorf("prepare %s: %w", doc.Filename, err)
		}

		rawBytes, _ := os.ReadFile(destPath)
		if err := s.store.UpdateDocumentRevision(ctx, doc.ID, destPath, 1, "PREPARED", sha256Hex(rawBytes)); err != nil {
			return nil, err
		}
		if doc.SourcePath != destPath {
			obsoleteSources = append(obsoleteSources, doc.SourcePath)
		}
	}

	if err := s.store.UpdateEnvelopeState(ctx, envID, "IN_PROGRESS", "PREPARED", ""); err != nil {
		return nil, err
	}
	for _, oldPath := range obsoleteSources {
		_ = os.Remove(oldPath)
	}
	_ = s.store.InsertEvent(ctx, envID, "ENVELOPE_PREPARED", "Portal User", map[string]any{
		"documentCount": len(detail.Documents),
		"signerCount":   len(detail.Signers),
		"fieldCount":    len(detail.Fields),
	})

	return s.store.GetEnvelopeDetail(ctx, envID)
}

type SignRequest struct {
	Submissions []adesify.FieldSubmission `json:"submissions"`
	ClientIP    string                    `json:"-"`
	UserAgent   string                    `json:"-"`
}

func (s *Service) SignAsSigner(ctx context.Context, envID, signerID string, req SignRequest) (*db.EnvelopeDetail, error) {
	unlock := s.lockEnvelope(envID)
	defer unlock()

	detail, err := s.store.GetEnvelopeDetailInternal(ctx, envID)
	if err != nil {
		return nil, err
	}
	if detail.Status != "IN_PROGRESS" {
		return nil, fmt.Errorf("envelope is not in signing phase (status: %s)", detail.Status)
	}

	var targetSigner *db.EnvelopeSigner
	for i := range detail.Signers {
		if detail.Signers[i].ID == signerID {
			targetSigner = &detail.Signers[i]
			break
		}
	}
	if targetSigner == nil {
		return nil, fmt.Errorf("signer %q not found in envelope", signerID)
	}

	isEligible := false
	for _, eid := range detail.EligibleSignerIDs {
		if eid == signerID {
			isEligible = true
			break
		}
	}
	if !isEligible {
		return nil, fmt.Errorf("signer %s (order %d) cannot sign yet; waiting on earlier signing order", targetSigner.DisplayName, targetSigner.SigningOrder)
	}

	p12B64, p12Pw, err := pki.LoadP12Base64(s.cfg.CertsDir, targetSigner.MockPkiID)
	if err != nil {
		return nil, err
	}

	subByField := map[string]adesify.FieldSubmission{}
	for _, sub := range req.Submissions {
		subByField[sub.FieldID] = sub
	}

	var targetStep db.SigningStep
	for _, st := range detail.SigningSteps {
		if st.SigningOrder == targetSigner.SigningOrder {
			targetStep = st
			break
		}
	}
	isQuorumStep := targetStep.QuorumRequired > 0 && targetStep.QuorumRequired < targetStep.TotalSigners

	// Group this signer's fields by document (either direct signer fields or next unclaimed quorum slot).
	signerFieldsByDoc := map[string][]db.DocumentField{}
	claimedSlot := 0
	if isQuorumStep {
		for slot := 1; slot <= targetStep.QuorumRequired; slot++ {
			hasUnsigned := false
			for _, f := range detail.Fields {
				if f.QuorumOrder == targetSigner.SigningOrder && f.SlotIndex == slot && !f.Signed {
					hasUnsigned = true
					break
				}
			}
			if hasUnsigned {
				claimedSlot = slot
				break
			}
		}
		if claimedSlot == 0 {
			return nil, fmt.Errorf("all quorum slots for order %d have already been claimed", targetSigner.SigningOrder)
		}
		for _, f := range detail.Fields {
			if f.QuorumOrder == targetSigner.SigningOrder && f.SlotIndex == claimedSlot && !f.Signed {
				signerFieldsByDoc[f.DocumentID] = append(signerFieldsByDoc[f.DocumentID], f)
			}
		}
	} else {
		for _, f := range detail.Fields {
			if f.SignerID == signerID && !f.Signed {
				signerFieldsByDoc[f.DocumentID] = append(signerFieldsByDoc[f.DocumentID], f)
			}
		}
	}

	for _, doc := range detail.Documents {
		docFields := signerFieldsByDoc[doc.ID]
		if len(docFields) == 0 {
			continue
		}

		var sigFields []db.DocumentField
		var nonSigFields []db.DocumentField
		for _, f := range docFields {
			if adesify.IsSignatureKind(f.FieldKind) {
				sigFields = append(sigFields, f)
			} else {
				nonSigFields = append(nonSigFields, f)
			}
		}

		// Build sign-direct passes: at most 1 SIGNATURE field per request.
		type signPass struct {
			fields []db.DocumentField
		}
		var passes []signPass
		if len(sigFields) == 0 {
			passes = append(passes, signPass{fields: nonSigFields})
		} else {
			for idx, sf := range sigFields {
				var passFields []db.DocumentField
				if idx == 0 {
					passFields = append(passFields, nonSigFields...)
				}
				passFields = append(passFields, sf)
				passes = append(passes, signPass{fields: passFields})
			}
		}

		currPath := doc.CurrentPath
		currRev := doc.Revision
		srcPassword := activeReadPassword(doc)

		for passIdx, p := range passes {
			var dtoFields []adesify.FieldDto
			for _, f := range p.fields {
				sub := subByField[f.ID]
				fdto, err := adesify.BuildSignField(f, sub)
				if err != nil {
					return nil, err
				}
				dtoFields = append(dtoFields, fdto)
			}

			currRev++
			destPath := filepath.ToSlash(filepath.Join(
				s.cfg.PortalDataDir, "envelopes", envID, "docs", doc.ID,
				fmt.Sprintf("v%d_signed_%s_p%d.pdf", currRev, targetSigner.MockPkiID, passIdx+1),
			))

			signReq := adesify.SignPassRequestDto{
				P12Base64:   p12B64,
				P12Password: p12Pw,
				TsaProfile:  s.cfg.DefaultTSAProfile,
				Document: adesify.SignPassDocumentConfigDto{
					DocumentID: doc.ID,
					Source: adesify.SourceDto{
						Path:     s.engineRef(currPath),
						Password: srcPassword,
					},
					Destination: adesify.DestinationDto{
						Path: s.engineRef(destPath),
					},
					Fields: dtoFields,
				},
			}

			if _, err := s.client.SignDirect(ctx, signReq); err != nil {
				return nil, fmt.Errorf("sign %s as %s: %w", doc.Filename, targetSigner.DisplayName, err)
			}

			// Mark fields signed in SQLite (binding quorum slot fields to this signer)
			for _, f := range p.fields {
				sub := subByField[f.ID]
				valRaw, _ := json.Marshal(sub)
				if err := s.store.MarkFieldSignedBySigner(ctx, f.ID, signerID, valRaw); err != nil {
					return nil, err
				}
			}

			rawBytes, _ := os.ReadFile(destPath)
			prevPath := currPath
			currPath = destPath
			if err := s.store.UpdateDocumentRevision(ctx, doc.ID, currPath, currRev, "B-T", sha256Hex(rawBytes)); err != nil {
				return nil, err
			}
			removeIfDifferent(prevPath, currPath)
		}
	}

	if err := s.store.MarkSignerSigned(ctx, signerID); err != nil {
		return nil, err
	}
	signEventDetails := map[string]any{
		"signerId":     targetSigner.ID,
		"certCn":       targetSigner.CertCN,
		"signingOrder": targetSigner.SigningOrder,
		"padesLevel":   "B-T",
		"tsaProfile":   s.cfg.DefaultTSAProfile,
		"ipAddress":    req.ClientIP,
		"device":       req.UserAgent,
	}
	if isQuorumStep {
		signEventDetails["claimedSlot"] = claimedSlot
		signEventDetails["quorumRequired"] = targetStep.QuorumRequired
		signEventDetails["totalSigners"] = targetStep.TotalSigners
	}
	_ = s.store.InsertEvent(ctx, envID, "SIGNER_SIGNED_BT", targetSigner.DisplayName, signEventDetails)

	// Reload to check quorum satisfaction and whether all steps are done
	updated, err := s.store.GetEnvelopeDetailInternal(ctx, envID)
	if err != nil {
		return nil, err
	}

	// If this step's quorum is now met, waive any remaining PENDING signers in the same step.
	for _, st := range updated.SigningSteps {
		if st.SigningOrder == targetSigner.SigningOrder && st.SignedCount >= st.QuorumRequired {
			waived, err := s.store.MarkStepRemainingSignersSkipped(ctx, envID, targetSigner.SigningOrder)
			if err != nil {
				return nil, err
			}
			if len(waived) > 0 {
				_ = s.store.InsertEvent(ctx, envID, "STEP_QUORUM_MET", "Portal Engine", map[string]any{
					"signingOrder":   st.SigningOrder,
					"quorumRequired": st.QuorumRequired,
					"totalSigners":   st.TotalSigners,
					"signedCount":    st.SignedCount,
					"waivedSigners":  waived,
				})
				updated, err = s.store.GetEnvelopeDetailInternal(ctx, envID)
				if err != nil {
					return nil, err
				}
			}
			break
		}
	}

	if len(updated.EligibleSignerIDs) > 0 {
		// At least B-T achieved on signed docs; keep envelope IN_PROGRESS.
		_ = s.store.UpdateEnvelopeState(ctx, envID, "IN_PROGRESS", "B-T", "")
		return s.store.GetEnvelopeDetail(ctx, envID)
	}

	// All signers completed: Extend all signed documents to B-LTA, then auto-generate, sign (B-T), and extend CoC to B-LTA.
	if err := s.finalizeEnvelopeToBLTAAndCoC(ctx, updated); err != nil {
		_ = s.store.UpdateEnvelopeState(ctx, envID, "IN_PROGRESS", "B-T", err.Error())
		_ = s.store.InsertEvent(ctx, envID, "FINALIZATION_ERROR", "Portal Engine", map[string]any{"error": err.Error()})
		return nil, err
	}

	return s.store.GetEnvelopeDetail(ctx, envID)
}

func (s *Service) finalizeEnvelopeToBLTAAndCoC(ctx context.Context, detail *db.EnvelopeDetail) error {
	var signedPaths []string

	// 1. Extend each signed document to PAdES-B-LTA
	for _, doc := range detail.Documents {
		if doc.PadesLevel != "B-T" && doc.PadesLevel != "B-LTA" {
			signedPaths = append(signedPaths, s.engineRef(doc.CurrentPath))
			continue
		}
		finalPath := filepath.ToSlash(filepath.Join(s.cfg.PortalDataDir, "envelopes", detail.ID, "docs", doc.ID, "final_lta.pdf"))
		extReq := adesify.ExtendRequestDto{
			Document: adesify.ExtendDocumentConfigDto{
				DocumentID: doc.ID,
				Source: adesify.SourceDto{
					Path:     s.engineRef(doc.CurrentPath),
					Password: activeReadPassword(doc),
				},
				Destination: adesify.DestinationDto{
					Path: s.engineRef(finalPath),
				},
			},
			TargetLevel:        "B-LTA",
			RevocationStrategy: "OCSP_CRL",
			TsaProfile:         s.cfg.DefaultTSAProfile,
		}
		if _, err := s.client.Extend(ctx, extReq); err != nil {
			return fmt.Errorf("extend %s to B-LTA: %w", doc.Filename, err)
		}
		rawBytes, _ := os.ReadFile(finalPath)
		if err := s.store.UpdateDocumentRevision(ctx, doc.ID, finalPath, doc.Revision+1, "B-LTA", sha256Hex(rawBytes)); err != nil {
			return err
		}
		removeIfDifferent(doc.CurrentPath, finalPath)
		signedPaths = append(signedPaths, s.engineRef(finalPath))
	}

	_ = s.store.InsertEvent(ctx, detail.ID, "EXTENDED_BLTA", "Portal Engine", map[string]any{
		"documentCount": len(signedPaths),
		"targetLevel":   "B-LTA",
		"tsaProfile":    s.cfg.DefaultTSAProfile,
	})

	// Reload events so CoC audit trail includes the B-LTA extension event as well.
	fresh, err := s.store.GetEnvelopeDetailInternal(ctx, detail.ID)
	if err != nil {
		return err
	}

	// 2. Prepare Certificate of Completion (CoC)
	cocDir := filepath.Join(s.cfg.PortalDataDir, "envelopes", detail.ID, "coc")
	if err := mkdirShared(s.cfg.PortalDataDir, cocDir); err != nil {
		return fmt.Errorf("create coc dir: %w", err)
	}
	cocPrepPath := filepath.ToSlash(filepath.Join(cocDir, "v1_prepared.pdf"))
	cocBtPath := filepath.ToSlash(filepath.Join(cocDir, "v2_signed_bt.pdf"))
	cocLtaPath := filepath.ToSlash(filepath.Join(cocDir, "final_lta.pdf"))

	stepByOrder := map[int]db.SigningStep{}
	for _, st := range fresh.SigningSteps {
		stepByOrder[st.SigningOrder] = st
	}

	participants := make([]adesify.CocParticipantDto, 0, len(fresh.Signers))
	for _, sg := range fresh.Signers {
		st := stepByOrder[sg.SigningOrder]
		isQ := st.QuorumRequired > 0 && st.QuorumRequired < st.TotalSigners
		status := "COMPLETED"
		role := fmt.Sprintf("SIGNER (Order %d · %s)", sg.SigningOrder, sg.KeyType)
		if sg.Status == "SKIPPED" {
			status = "WAIVED"
			role = fmt.Sprintf("SIGNER (Order %d · Quorum %d/%d · Waived)", sg.SigningOrder, st.QuorumRequired, st.TotalSigners)
		} else if isQ {
			role = fmt.Sprintf("SIGNER (Order %d · Quorum %d/%d · %s)", sg.SigningOrder, st.QuorumRequired, st.TotalSigners, sg.KeyType)
		}
		participants = append(participants, adesify.CocParticipantDto{
			Name:   sg.DisplayName,
			Email:  sg.Email,
			Role:   role,
			Status: status,
		})
	}

	auditLogs := make([]adesify.CocAuditLogDto, 0, len(fresh.Events))
	for _, ev := range fresh.Events {
		// Exclude system/transient failure events from the legal Certificate of Completion
		if strings.HasSuffix(ev.EventType, "_FAILED") || strings.HasSuffix(ev.EventType, "_ERROR") {
			continue
		}
		var details map[string]any
		_ = json.Unmarshal(ev.DetailsJSON, &details)
		var sess *adesify.CocSessionContextDto
		if ip, _ := details["ipAddress"].(string); ip != "" {
			dev, _ := details["device"].(string)
			sess = &adesify.CocSessionContextDto{
				IPAddress:  ip,
				Device:     dev,
				AuthMethod: "Demo Portal (Mock PKI)",
			}
		}
		var customDetails []string
		if ev.EventType == "STEP_QUORUM_MET" {
			ord, _ := details["signingOrder"].(float64)
			qr, _ := details["quorumRequired"].(float64)
			tot, _ := details["totalSigners"].(float64)
			var waivedNames []string
			if rawWaived, ok := details["waivedSigners"].([]any); ok {
				for _, w := range rawWaived {
					if s, ok := w.(string); ok {
						waivedNames = append(waivedNames, s)
					}
				}
			}
			summary := fmt.Sprintf("Step %d quorum satisfied (%d of %d)", int(ord), int(qr), int(tot))
			if len(waivedNames) > 0 {
				summary += "; waived: " + strings.Join(waivedNames, ", ")
			}
			customDetails = append(customDetails, summary)
		}
		ts := ev.CreatedAt
		if parsed, parseErr := time.Parse(time.RFC3339, ev.CreatedAt); parseErr == nil {
			ts = parsed.UTC().Format("2006-01-02 15:04:05 UTC")
		}
		auditLogs = append(auditLogs, adesify.CocAuditLogDto{
			Timestamp:       ts,
			Event:           ev.EventType,
			ParticipantName: ev.Actor,
			SessionContext:  sess,
			CustomDetails:   customDetails,
		})
	}

	cocReq := adesify.GenerateCocRequestDto{
		EnvelopeID:          fresh.ID,
		EnvelopeStatus:      "COMPLETED",
		SignedDocumentPaths: signedPaths,
		Participants:        participants,
		AuditLogs:           auditLogs,
		IconColor:           "#1E3A8A",
		Destination: adesify.DestinationDto{
			Path: s.engineRef(cocPrepPath),
		},
		Fields: []adesify.FieldDto{
			{
				FieldName: "CoC_Seal",
				FieldType: "SIGNATURE",
				Placement: &adesify.FieldLocationDto{
					Width:  175,
					Height: 42,
					Anchor: &adesify.CoordinateAnchorDto{
						Type: "COORDINATE",
						Page: 1,
						X:    395,
						Y:    22,
					},
					Alignment: &adesify.PlacementAlignmentDto{
						Horizontal: "left",
						Vertical:   "top",
					},
				},
			},
		},
	}

	if _, err := s.client.PrepareCoc(ctx, cocReq); err != nil {
		return fmt.Errorf("prepare-coc: %w", err)
	}

	// 3. Sign CoC with Seal Keystore (B-T)
	sealB64, sealPw, sealLabel, err := pki.LoadCocSealP12Base64(s.cfg.CertsDir)
	if err != nil {
		return fmt.Errorf("load CoC seal keystore: %w", err)
	}
	cocSignReq := adesify.SignPassRequestDto{
		P12Base64:   sealB64,
		P12Password: sealPw,
		TsaProfile:  s.cfg.DefaultTSAProfile,
		Document: adesify.SignPassDocumentConfigDto{
			DocumentID: fresh.ID + "-coc",
			Source:     adesify.SourceDto{Path: s.engineRef(cocPrepPath)},
			Destination: adesify.DestinationDto{
				Path: s.engineRef(cocBtPath),
			},
			Fields: []adesify.FieldDto{
				{
					FieldName: "CoC_Seal",
					FieldType: "SIGNATURE",
					Value:     "CoC_Seal_id",
					Appearance: &adesify.AppearanceDto{
						Texts: []adesify.AppearanceTextDto{
							{
								Value: "Sealed by {{cert:cn}}\n{{date:dd MMM yyyy HH:mm}} UTC",
								Alignment: &adesify.AlignmentDto{
									Horizontal: "center",
									Vertical:   "center",
								},
								Style: &adesify.StyleDto{
									FontProfile: "notoSansBold",
									FontSize:    "8",
									Color:       "#1E3A8A",
								},
							},
						},
					},
				},
			},
		},
	}

	if _, err := s.client.SignDirect(ctx, cocSignReq); err != nil {
		return fmt.Errorf("sign CoC (%s): %w", sealLabel, err)
	}
	removeIfDifferent(cocPrepPath, cocBtPath)

	// 4. Extend CoC to B-LTA
	cocExtReq := adesify.ExtendRequestDto{
		Document: adesify.ExtendDocumentConfigDto{
			DocumentID: fresh.ID + "-coc",
			Source:     adesify.SourceDto{Path: s.engineRef(cocBtPath)},
			Destination: adesify.DestinationDto{
				Path: s.engineRef(cocLtaPath),
			},
		},
		TargetLevel:        "B-LTA",
		RevocationStrategy: "OCSP_CRL",
		TsaProfile:         s.cfg.DefaultTSAProfile,
	}

	if _, err := s.client.Extend(ctx, cocExtReq); err != nil {
		return fmt.Errorf("extend CoC to B-LTA: %w", err)
	}

	if err := s.store.MarkEnvelopeCompleted(ctx, detail.ID, cocLtaPath, "B-LTA"); err != nil {
		return err
	}
	removeIfDifferent(cocBtPath, cocLtaPath)
	_ = s.store.InsertEvent(ctx, detail.ID, "COC_SEALED_BLTA", sealLabel, map[string]any{
		"cocPath":    cocLtaPath,
		"padesLevel": "B-LTA",
	})
	return nil
}

func (s *Service) VerifyDocument(ctx context.Context, envID, docID string) (map[string]any, error) {
	doc, err := s.store.GetDocument(ctx, envID, docID)
	if err != nil {
		return nil, err
	}
	return s.client.Verify(ctx, adesify.VerifyRequestDto{
		Document: adesify.VerifyDocumentConfigDto{
			DocumentID: doc.ID,
			Source: adesify.SourceDto{
				Path:     s.engineRef(doc.CurrentPath),
				Password: activeReadPassword(doc),
			},
		},
		Diagnostics: &adesify.VerifyDiagnosticsDto{IncludeFields: true},
	})
}

func (s *Service) VerifyCoc(ctx context.Context, envID string) (map[string]any, error) {
	detail, err := s.store.GetEnvelopeDetailInternal(ctx, envID)
	if err != nil {
		return nil, err
	}
	if detail.CocPath == "" {
		return nil, fmt.Errorf("certificate of completion not yet generated for envelope %s", envID)
	}
	return s.client.Verify(ctx, adesify.VerifyRequestDto{
		Document: adesify.VerifyDocumentConfigDto{
			DocumentID: envID + "-coc",
			Source:     adesify.SourceDto{Path: s.engineRef(detail.CocPath)},
		},
		Diagnostics: &adesify.VerifyDiagnosticsDto{IncludeFields: true},
	})
}

func (s *Service) GetDocumentFile(ctx context.Context, envID, docID string) (db.EnvelopeDocument, error) {
	return s.store.GetDocument(ctx, envID, docID)
}

func (s *Service) GetCocPath(ctx context.Context, envID string) (string, string, error) {
	detail, err := s.store.GetEnvelopeDetailInternal(ctx, envID)
	if err != nil {
		return "", "", err
	}
	if detail.CocPath == "" {
		return "", "", os.ErrNotExist
	}
	return detail.CocPath, fmt.Sprintf("%s-certificate-of-completion.pdf", detail.ID), nil
}

func (s *Service) DeleteEnvelope(ctx context.Context, envID string) error {
	unlock := s.lockEnvelope(envID)
	defer func() {
		unlock()
		s.cleanupEnvelopeLock(envID)
	}()

	if err := s.store.DeleteEnvelope(ctx, envID); err != nil {
		return err
	}
	envDir := filepath.Join(s.cfg.PortalDataDir, "envelopes", envID)
	if err := os.RemoveAll(envDir); err != nil {
		return fmt.Errorf("remove envelope files: %w", err)
	}
	return nil
}

// GetViewerPassword returns the active password needed by PDF.js to preview a document in the demo portal.
func (s *Service) GetViewerPassword(ctx context.Context, envID, docID string) (string, error) {
	doc, err := s.store.GetDocument(ctx, envID, docID)
	if err != nil {
		return "", err
	}
	return activeReadPassword(doc), nil
}

func activeReadPassword(doc db.EnvelopeDocument) string {
	if doc.Revision == 0 {
		return doc.SourcePassword
	}
	if doc.DestOwnerPassword != "" {
		return doc.DestOwnerPassword
	}
	if doc.DestUserPassword != "" {
		return doc.DestUserPassword
	}
	return ""
}

func sha256Hex(b []byte) string {
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:])
}

func (s *Service) engineRef(localPath string) string {
	baseURL := strings.TrimRight(strings.TrimSpace(s.cfg.PortalPublicURL), "/")
	if baseURL == "" {
		return localPath
	}
	rel, err := filepath.Rel(s.cfg.PortalDataDir, localPath)
	if err != nil || strings.HasPrefix(rel, "..") {
		return localPath
	}
	return baseURL + "/internal/files/" + filepath.ToSlash(rel)
}

func removeIfDifferent(oldPath, newPath string) {
	if oldPath != "" && oldPath != newPath {
		_ = os.Remove(oldPath)
	}
}

// mkdirShared creates targetDir and ensures every directory from baseDir down to targetDir
// is world-writable (0777) so non-root adesify-pades (uid=100) can write prepared/signed/LTA PDFs.
func mkdirShared(baseDir, targetDir string) error {
	if err := os.MkdirAll(targetDir, 0o777); err != nil {
		return err
	}
	cleanBase := filepath.Clean(baseDir)
	curr := filepath.Clean(targetDir)
	for {
		_ = os.Chmod(curr, 0o777)
		if curr == cleanBase || curr == "." || curr == string(filepath.Separator) {
			break
		}
		parent := filepath.Dir(curr)
		if parent == curr {
			break
		}
		curr = parent
	}
	return nil
}

// EnsureSharedStoragePermissions relaxes permissions on existing portal directories at startup.
func EnsureSharedStoragePermissions(portalDataDir string) {
	_ = os.MkdirAll(portalDataDir, 0o777)
	_ = filepath.WalkDir(portalDataDir, func(path string, d os.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.IsDir() {
			_ = os.Chmod(path, 0o777)
		}
		return nil
	})
}
