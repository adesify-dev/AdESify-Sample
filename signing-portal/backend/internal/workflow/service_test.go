package workflow

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sync"
	"testing"

	"adesify-signing-portal/internal/adesify"
	"adesify-signing-portal/internal/config"
	"adesify-signing-portal/internal/db"
)

func TestParallelSequentialWorkflowAndCoC(t *testing.T) {
	tmpDir := t.TempDir()
	certsDir := filepath.Join(tmpDir, "certs")
	portalDir := filepath.Join(tmpDir, "portal")
	if err := os.MkdirAll(certsDir, 0o755); err != nil {
		t.Fatal(err)
	}
	for _, fn := range []string{"signer1.p12", "signer2.p12", "signer3.p12"} {
		if err := os.WriteFile(filepath.Join(certsDir, fn), []byte("mock-p12"), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	var mu sync.Mutex
	var calls []string
	var prepareHasSecurity bool
	var signSourcePasswords []string
	var signTsaProfiles []string

	mockEngine := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		calls = append(calls, r.URL.Path)
		mu.Unlock()

		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)

		// Write dummy destination file so sha256/reads succeed.
		writeDest := func(docObj map[string]any) {
			if dest, ok := docObj["destination"].(map[string]any); ok {
				if p, ok := dest["path"].(string); ok && p != "" {
					_ = os.MkdirAll(filepath.Dir(p), 0o755)
					_ = os.WriteFile(p, []byte("%PDF-1.7\n%mock\n"), 0o644)
				}
			}
		}

		switch r.URL.Path {
		case "/v1/pades/prepare":
			doc := body["document"].(map[string]any)
			if dest, ok := doc["destination"].(map[string]any); ok {
				if _, hasSec := dest["security"]; hasSec {
					prepareHasSecurity = true
				}
			}
			writeDest(doc)
		case "/v1/pades/sign-direct":
			if tp, ok := body["tsaProfile"].(string); ok {
				signTsaProfiles = append(signTsaProfiles, tp)
			}
			doc := body["document"].(map[string]any)
			if src, ok := doc["source"].(map[string]any); ok {
				if pw, ok := src["password"].(string); ok && pw != "" {
					signSourcePasswords = append(signSourcePasswords, pw)
				}
			}
			writeDest(doc)
		case "/v1/pades/extend-direct":
			doc := body["document"].(map[string]any)
			writeDest(doc)
		case "/v1/pades/prepare-coc":
			writeDest(body)
		case "/v1/pades/verify":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"statusCode": 200,
				"data": map[string]any{
					"overallStatus": "VALID",
					"summary": map[string]any{
						"highestPadesLevel": "PAdES-B-LTA",
						"isLtvEnabled":      true,
					},
				},
			})
			return
		}

		_ = json.NewEncoder(w).Encode(map[string]any{"statusCode": 200, "status": "OK"})
	}))
	defer mockEngine.Close()

	store, err := db.Open(filepath.Join(portalDir, "portal.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()

	cfg := config.Config{
		AdesifyEngineURL:  mockEngine.URL,
		AdesifyMockPkiURL: mockEngine.URL,
		DefaultTSAProfile: "test",
		StorageBaseDir:    tmpDir,
		PortalDataDir:     portalDir,
		CertsDir:          certsDir,
	}
	client := adesify.NewClient(cfg.AdesifyEngineURL, cfg.AdesifyMockPkiURL, "")
	svc := NewService(cfg, store, client)

	ctx := context.Background()
	env, err := svc.CreateEnvelope(ctx, "Parallel + Sequential Demo")
	if err != nil {
		t.Fatal(err)
	}

	// Upload 2 PDFs (second with dest encryption)
	env, err = svc.UploadDocument(ctx, env.ID, "doc1.pdf", bytes.NewReader([]byte("%PDF-1.7\n1")), "", "", "")
	if err != nil {
		t.Fatal(err)
	}
	env, err = svc.UploadDocument(ctx, env.ID, "doc2.pdf", bytes.NewReader([]byte("%PDF-1.7\n2")), "src123", "dst123", "")
	if err != nil {
		t.Fatal(err)
	}

	// 3 signers: signer1 & signer2 at order 1 (parallel), signer3 at order 2 (sequential)
	env, err = svc.SetSigners(ctx, env.ID, []SignerInput{
		{MockPkiID: "signer1", SigningOrder: 1},
		{MockPkiID: "signer2", SigningOrder: 1},
		{MockPkiID: "signer3", SigningOrder: 2},
	}, nil)
	if err != nil {
		t.Fatal(err)
	}

	signerByPki := map[string]string{}
	for _, sg := range env.Signers {
		signerByPki[sg.MockPkiID] = sg.ID
	}

	// Verify a second envelope can reuse the same mock-pki signers without UNIQUE constraint collision
	env2, err := svc.CreateEnvelope(ctx, "Second Envelope")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.SetSigners(ctx, env2.ID, []SignerInput{{MockPkiID: "signer1", SigningOrder: 1}}, nil); err != nil {
		t.Fatalf("second envelope SetSigners failed: %v", err)
	}

	// Assign fields across both docs
	cfrCfg, _ := json.Marshal(adesify.FieldConfig{DefaultReason: "Reviewed and Approved", TimezoneLabel: "UTC"})
	env, err = svc.SetFields(ctx, env.ID, []FieldInput{
		{DocumentID: env.Documents[0].ID, SignerID: signerByPki["signer1"], FieldName: "S1_CFR", FieldKind: "CFR_PART_21_SIGNATURE", Page: 1, X: 60, Y: 100, Width: 255, Height: 60, Config: cfrCfg},
		{DocumentID: env.Documents[0].ID, SignerID: signerByPki["signer2"], FieldName: "S2_Sig", FieldKind: "SIGNATURE", Page: 1, X: 60, Y: 200, Width: 180, Height: 50},
		{DocumentID: env.Documents[1].ID, SignerID: signerByPki["signer3"], FieldName: "S3_CFR", FieldKind: "CFR_PART_21_SIGNATURE", Page: 1, X: 80, Y: 140, Width: 255, Height: 60, Config: cfrCfg},
	})
	if err != nil {
		t.Fatal(err)
	}

	env, err = svc.PrepareEnvelope(ctx, env.ID)
	if err != nil {
		t.Fatalf("PrepareEnvelope failed: %v", err)
	}
	if !prepareHasSecurity {
		t.Fatalf("expected destination.security on encrypted doc prepare")
	}
	if len(env.EligibleSignerIDs) != 2 {
		t.Fatalf("expected 2 parallel eligible signers at order 1, got %v", env.EligibleSignerIDs)
	}

	fieldByName := map[string]string{}
	for _, f := range env.Fields {
		fieldByName[f.FieldName] = f.ID
	}

	// Signer 3 (order 2) must be rejected before order 1 finishes
	if _, err := svc.SignAsSigner(ctx, env.ID, signerByPki["signer3"], SignRequest{}); err == nil {
		t.Fatalf("expected order 2 signer to be blocked while order 1 pending")
	}

	// Signer 2 signs first (parallel)
	env, err = svc.SignAsSigner(ctx, env.ID, signerByPki["signer2"], SignRequest{
		Submissions: []adesify.FieldSubmission{
			{FieldID: fieldByName["S2_Sig"], ImageBase64: "data:image/png;base64,AAA="},
		},
	})
	if err != nil {
		t.Fatalf("Signer 2 sign failed: %v", err)
	}
	if env.Status != "IN_PROGRESS" || len(env.EligibleSignerIDs) != 1 || env.EligibleSignerIDs[0] != signerByPki["signer1"] {
		t.Fatalf("unexpected state after signer 2: status=%s eligible=%v", env.Status, env.EligibleSignerIDs)
	}

	// Signer 1 signs second (completes tier 1, unlocks signer 3)
	env, err = svc.SignAsSigner(ctx, env.ID, signerByPki["signer1"], SignRequest{
		Submissions: []adesify.FieldSubmission{
			{FieldID: fieldByName["S1_CFR"], ImageBase64: "data:image/png;base64,BBB=", Reason: "QA Signoff"},
		},
	})
	if err != nil {
		t.Fatalf("Signer 1 sign failed: %v", err)
	}
	if len(env.EligibleSignerIDs) != 1 || env.EligibleSignerIDs[0] != signerByPki["signer3"] {
		t.Fatalf("expected signer3 to unlock, got %v", env.EligibleSignerIDs)
	}

	// Signer 3 signs encrypted doc2 -> triggers B-LTA + Auto CoC (prepare-coc -> sign -> extend)
	env, err = svc.SignAsSigner(ctx, env.ID, signerByPki["signer3"], SignRequest{
		Submissions: []adesify.FieldSubmission{
			{FieldID: fieldByName["S3_CFR"], ImageBase64: "data:image/png;base64,CCC=", Reason: "Final Approval"},
		},
	})
	if err != nil {
		t.Fatalf("Signer 3 sign failed: %v", err)
	}
	if env.Status != "COMPLETED" || env.PadesLevel != "B-LTA" || env.CocPadesLevel != "B-LTA" {
		t.Fatalf("expected COMPLETED B-LTA + CoC B-LTA, got status=%s pades=%s coc=%s", env.Status, env.PadesLevel, env.CocPadesLevel)
	}
	if len(signSourcePasswords) == 0 || signSourcePasswords[0] != "dst123" {
		t.Fatalf("expected destination password forwarded to sign-direct on encrypted doc, got %v", signSourcePasswords)
	}
	for _, tp := range signTsaProfiles {
		if tp != "test" {
			t.Fatalf("expected default tsaProfile=test, got %q", tp)
		}
	}

	// Verify intermediate PDFs were cleaned up (only final_lta.pdf remains in each doc dir and coc dir)
	for _, doc := range env.Documents {
		docDir := filepath.Join(portalDir, "envelopes", env.ID, "docs", doc.ID)
		entries, err := os.ReadDir(docDir)
		if err != nil {
			t.Fatalf("read docDir %s: %v", docDir, err)
		}
		if len(entries) != 1 || entries[0].Name() != "final_lta.pdf" {
			t.Fatalf("expected only final_lta.pdf in %s, got %d files", docDir, len(entries))
		}
	}
	cocDir := filepath.Join(portalDir, "envelopes", env.ID, "coc")
	cocEntries, err := os.ReadDir(cocDir)
	if err != nil {
		t.Fatalf("read cocDir %s: %v", cocDir, err)
	}
	if len(cocEntries) != 1 || cocEntries[0].Name() != "final_lta.pdf" {
		t.Fatalf("expected only final_lta.pdf in %s, got %d files", cocDir, len(cocEntries))
	}

	// Verify Delete removes DB record and disk folder
	envDir := filepath.Join(portalDir, "envelopes", env.ID)
	if err := svc.DeleteEnvelope(ctx, env.ID); err != nil {
		t.Fatalf("DeleteEnvelope failed: %v", err)
	}
	if _, err := os.Stat(envDir); !os.IsNotExist(err) {
		t.Fatalf("expected %s to be deleted", envDir)
	}
}

func TestQuorumSlotsWorkflowAndCoC(t *testing.T) {
	tmpDir := t.TempDir()
	certsDir := filepath.Join(tmpDir, "certs")
	portalDir := filepath.Join(tmpDir, "portal")
	if err := os.MkdirAll(certsDir, 0o755); err != nil {
		t.Fatal(err)
	}
	for _, fn := range []string{"signer1.p12", "signer2.p12", "signer3.p12", "signer4.p12"} {
		if err := os.WriteFile(filepath.Join(certsDir, fn), []byte("mock-p12"), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	var mu sync.Mutex
	var cocBody map[string]any
	var preparedFieldCount int

	mockEngine := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)

		writeDest := func(docObj map[string]any) {
			if dest, ok := docObj["destination"].(map[string]any); ok {
				if p, ok := dest["path"].(string); ok && p != "" {
					_ = os.MkdirAll(filepath.Dir(p), 0o755)
					_ = os.WriteFile(p, []byte("%PDF-1.7\n%mock\n"), 0o644)
				}
			}
		}

		switch r.URL.Path {
		case "/v1/pades/prepare":
			doc := body["document"].(map[string]any)
			if fields, ok := doc["fields"].([]any); ok {
				mu.Lock()
				preparedFieldCount = len(fields)
				mu.Unlock()
			}
			writeDest(doc)
		case "/v1/pades/sign-direct", "/v1/pades/extend-direct":
			doc := body["document"].(map[string]any)
			writeDest(doc)
		case "/v1/pades/prepare-coc":
			mu.Lock()
			cocBody = body
			mu.Unlock()
			writeDest(body)
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"statusCode": 200, "status": "OK"})
	}))
	defer mockEngine.Close()

	store, err := db.Open(filepath.Join(portalDir, "portal.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()

	cfg := config.Config{
		AdesifyEngineURL:  mockEngine.URL,
		AdesifyMockPkiURL: mockEngine.URL,
		DefaultTSAProfile: "test",
		StorageBaseDir:    tmpDir,
		PortalDataDir:     portalDir,
		CertsDir:          certsDir,
	}
	svc := NewService(cfg, store, adesify.NewClient(cfg.AdesifyEngineURL, cfg.AdesifyMockPkiURL, ""))
	ctx := context.Background()

	env, err := svc.CreateEnvelope(ctx, "Quorum 2-of-3 + Final Approver")
	if err != nil {
		t.Fatal(err)
	}
	env, err = svc.UploadDocument(ctx, env.ID, "board_resolution.pdf", bytes.NewReader([]byte("%PDF-1.7\n1")), "", "", "")
	if err != nil {
		t.Fatal(err)
	}

	// Step 1: 3 signers with quorum 2-of-3; Step 2: 1 sequential approver
	env, err = svc.SetSigners(ctx, env.ID, []SignerInput{
		{MockPkiID: "signer1", SigningOrder: 1},
		{MockPkiID: "signer2", SigningOrder: 1},
		{MockPkiID: "signer3", SigningOrder: 1},
		{MockPkiID: "signer4", SigningOrder: 2},
	}, map[int]int{1: 2, 2: 1})
	if err != nil {
		t.Fatal(err)
	}

	signerByPki := map[string]string{}
	for _, sg := range env.Signers {
		signerByPki[sg.MockPkiID] = sg.ID
	}

	// Place 2 quorum slots for Step 1 + 1 direct field for Step 2 (total 3 fields, zero unused boxes)
	cfrCfg, _ := json.Marshal(adesify.FieldConfig{DefaultReason: "Board Approval", TimezoneLabel: "UTC"})
	env, err = svc.SetFields(ctx, env.ID, []FieldInput{
		{DocumentID: env.Documents[0].ID, QuorumOrder: 1, SlotIndex: 1, FieldName: "Q1_Slot1", FieldKind: "CFR_PART_21_SIGNATURE", Page: 1, X: 50, Y: 100, Width: 255, Height: 60, Config: cfrCfg},
		{DocumentID: env.Documents[0].ID, QuorumOrder: 1, SlotIndex: 2, FieldName: "Q1_Slot2", FieldKind: "CFR_PART_21_SIGNATURE", Page: 1, X: 50, Y: 180, Width: 255, Height: 60, Config: cfrCfg},
		{DocumentID: env.Documents[0].ID, SignerID: signerByPki["signer4"], FieldName: "Final_Sig", FieldKind: "SIGNATURE", Page: 1, X: 50, Y: 260, Width: 180, Height: 50},
	})
	if err != nil {
		t.Fatal(err)
	}

	env, err = svc.PrepareEnvelope(ctx, env.ID)
	if err != nil {
		t.Fatalf("PrepareEnvelope failed: %v", err)
	}
	if preparedFieldCount != 3 {
		t.Fatalf("expected 3 prepared fields (2 quorum slots + 1 final), got %d", preparedFieldCount)
	}
	if len(env.EligibleSignerIDs) != 3 {
		t.Fatalf("expected all 3 Step 1 signers eligible initially, got %v", env.EligibleSignerIDs)
	}

	fieldByName := map[string]string{}
	for _, f := range env.Fields {
		fieldByName[f.FieldName] = f.ID
	}

	// Step 2 signer must be blocked
	if _, err := svc.SignAsSigner(ctx, env.ID, signerByPki["signer4"], SignRequest{}); err == nil {
		t.Fatalf("expected Step 2 signer to be blocked while Step 1 quorum is unsatisfied")
	}

	// Signer 3 signs first -> claims Slot 1
	env, err = svc.SignAsSigner(ctx, env.ID, signerByPki["signer3"], SignRequest{
		Submissions: []adesify.FieldSubmission{
			{FieldID: fieldByName["Q1_Slot1"], ImageBase64: "data:image/png;base64,AAA=", Reason: "Approved"},
		},
	})
	if err != nil {
		t.Fatalf("signer3 sign failed: %v", err)
	}
	if env.Status != "IN_PROGRESS" || len(env.EligibleSignerIDs) != 2 {
		t.Fatalf("expected 2 remaining eligible signers in Step 1, got status=%s eligible=%v", env.Status, env.EligibleSignerIDs)
	}

	// Signer 1 signs second -> claims Slot 2 -> Step 1 quorum (2/3) met -> signer2 SKIPPED -> signer4 unlocks
	env, err = svc.SignAsSigner(ctx, env.ID, signerByPki["signer1"], SignRequest{
		Submissions: []adesify.FieldSubmission{
			{FieldID: fieldByName["Q1_Slot2"], ImageBase64: "data:image/png;base64,BBB=", Reason: "Seconded"},
		},
	})
	if err != nil {
		t.Fatalf("signer1 sign failed: %v", err)
	}
	if len(env.EligibleSignerIDs) != 1 || env.EligibleSignerIDs[0] != signerByPki["signer4"] {
		t.Fatalf("expected signer4 to unlock after Step 1 quorum met, got %v", env.EligibleSignerIDs)
	}
	for _, sg := range env.Signers {
		if sg.MockPkiID == "signer2" && sg.Status != "SKIPPED" {
			t.Fatalf("expected signer2 to be SKIPPED (waived), got %s", sg.Status)
		}
	}
	// Waived signer2 must be rejected if they attempt to sign
	if _, err := svc.SignAsSigner(ctx, env.ID, signerByPki["signer2"], SignRequest{}); err == nil {
		t.Fatalf("expected waived signer2 to be rejected")
	}

	// Signer 4 signs Step 2 -> completes envelope
	env, err = svc.SignAsSigner(ctx, env.ID, signerByPki["signer4"], SignRequest{
		Submissions: []adesify.FieldSubmission{
			{FieldID: fieldByName["Final_Sig"], ImageBase64: "data:image/png;base64,CCC="},
		},
	})
	if err != nil {
		t.Fatalf("signer4 sign failed: %v", err)
	}
	if env.Status != "COMPLETED" || env.PadesLevel != "B-LTA" || env.CocPadesLevel != "B-LTA" {
		t.Fatalf("expected COMPLETED B-LTA + CoC B-LTA, got status=%s pades=%s coc=%s", env.Status, env.PadesLevel, env.CocPadesLevel)
	}

	// Verify every single prepared field is signed and bound to an actual signer
	for _, f := range env.Fields {
		if !f.Signed || f.SignerID == "" {
			t.Fatalf("expected field %s to be signed and bound to a signer, got signed=%v signerId=%q", f.FieldName, f.Signed, f.SignerID)
		}
	}

	// Verify CoC includes waived participant and STEP_QUORUM_MET audit log
	mu.Lock()
	defer mu.Unlock()
	if cocBody == nil {
		t.Fatalf("expected prepare-coc to be called")
	}
	foundWaived := false
	if parts, ok := cocBody["participants"].([]any); ok {
		for _, p := range parts {
			pm := p.(map[string]any)
			if pm["status"] == "WAIVED" {
				foundWaived = true
			}
		}
	}
	if !foundWaived {
		t.Fatalf("expected WAIVED participant in CoC payload, got %+v", cocBody["participants"])
	}
	foundQuorumEvent := false
	if logs, ok := cocBody["auditLogs"].([]any); ok {
		for _, l := range logs {
			lm := l.(map[string]any)
			if lm["event"] == "STEP_QUORUM_MET" {
				foundQuorumEvent = true
			}
		}
	}
	if !foundQuorumEvent {
		t.Fatalf("expected STEP_QUORUM_MET event in CoC auditLogs")
	}
}

func TestSingleStepQuorumCompletesEnvelope(t *testing.T) {
	tmpDir := t.TempDir()
	certsDir := filepath.Join(tmpDir, "certs")
	portalDir := filepath.Join(tmpDir, "portal")
	if err := os.MkdirAll(certsDir, 0o755); err != nil {
		t.Fatal(err)
	}
	for _, fn := range []string{"signer1.p12", "signer2.p12"} {
		if err := os.WriteFile(filepath.Join(certsDir, fn), []byte("mock-p12"), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	mockEngine := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		writeDest := func(docObj map[string]any) {
			if dest, ok := docObj["destination"].(map[string]any); ok {
				if p, ok := dest["path"].(string); ok && p != "" {
					_ = os.MkdirAll(filepath.Dir(p), 0o755)
					_ = os.WriteFile(p, []byte("%PDF-1.7\n%mock\n"), 0o644)
				}
			}
		}
		if r.URL.Path == "/v1/pades/prepare-coc" {
			writeDest(body)
		} else if doc, ok := body["document"].(map[string]any); ok {
			writeDest(doc)
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"statusCode": 200, "status": "OK"})
	}))
	defer mockEngine.Close()

	store, err := db.Open(filepath.Join(portalDir, "portal.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer store.Close()

	cfg := config.Config{
		AdesifyEngineURL:  mockEngine.URL,
		AdesifyMockPkiURL: mockEngine.URL,
		DefaultTSAProfile: "test",
		StorageBaseDir:    tmpDir,
		PortalDataDir:     portalDir,
		CertsDir:          certsDir,
	}
	svc := NewService(cfg, store, adesify.NewClient(cfg.AdesifyEngineURL, cfg.AdesifyMockPkiURL, ""))
	ctx := context.Background()

	env, err := svc.CreateEnvelope(ctx, "Any 1 of 2 Demo")
	if err != nil {
		t.Fatal(err)
	}
	env, err = svc.UploadDocument(ctx, env.ID, "doc.pdf", bytes.NewReader([]byte("%PDF-1.7\n1")), "", "", "")
	if err != nil {
		t.Fatal(err)
	}
	env, err = svc.SetSigners(ctx, env.ID, []SignerInput{
		{MockPkiID: "signer1", SigningOrder: 1},
		{MockPkiID: "signer2", SigningOrder: 1},
	}, map[int]int{1: 1})
	if err != nil {
		t.Fatal(err)
	}
	env, err = svc.SetFields(ctx, env.ID, []FieldInput{
		{DocumentID: env.Documents[0].ID, QuorumOrder: 1, SlotIndex: 1, FieldName: "AnyOne_Sig", FieldKind: "SIGNATURE", Page: 1, X: 60, Y: 100, Width: 180, Height: 50},
	})
	if err != nil {
		t.Fatal(err)
	}
	env, err = svc.PrepareEnvelope(ctx, env.ID)
	if err != nil {
		t.Fatal(err)
	}

	var signer2ID string
	for _, sg := range env.Signers {
		if sg.MockPkiID == "signer2" {
			signer2ID = sg.ID
		}
	}

	env, err = svc.SignAsSigner(ctx, env.ID, signer2ID, SignRequest{
		Submissions: []adesify.FieldSubmission{
			{FieldID: env.Fields[0].ID, ImageBase64: "data:image/png;base64,AAA="},
		},
	})
	if err != nil {
		t.Fatalf("1-of-2 sign failed: %v", err)
	}
	if env.Status != "COMPLETED" || env.PadesLevel != "B-LTA" {
		t.Fatalf("expected immediate COMPLETED B-LTA on 1-of-2 quorum, got status=%s pades=%s", env.Status, env.PadesLevel)
	}
	for _, sg := range env.Signers {
		if sg.MockPkiID == "signer1" && sg.Status != "SKIPPED" {
			t.Fatalf("expected signer1 to be SKIPPED, got %s", sg.Status)
		}
	}
}
