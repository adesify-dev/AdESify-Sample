package db

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"time"

	_ "modernc.org/sqlite"
)

// Store wraps SQLite persistence for signing envelopes, documents, signers, fields, and audit events.
type Store struct {
	db *sql.DB
}

type Envelope struct {
	ID            string  `json:"id"`
	Title         string  `json:"title"`
	Status        string  `json:"status"`     // DRAFT | IN_PROGRESS | COMPLETED | FAILED
	PadesLevel    string  `json:"padesLevel"` // NONE | PREPARED | B-T | B-LTA
	CocPath       string  `json:"cocPath,omitempty"`
	CocPadesLevel string  `json:"cocPadesLevel,omitempty"`
	ErrorMessage  string  `json:"errorMessage,omitempty"`
	CreatedAt     string  `json:"createdAt"`
	UpdatedAt     string  `json:"updatedAt"`
	CompletedAt   *string `json:"completedAt,omitempty"`
}

type EnvelopeDocument struct {
	ID                string `json:"id"`
	EnvelopeID        string `json:"envelopeId"`
	DocOrder          int    `json:"docOrder"`
	Filename          string `json:"filename"`
	PageCount         int    `json:"pageCount"`
	SourcePassword    string `json:"sourcePassword,omitempty"`
	DestUserPassword  string `json:"destUserPassword,omitempty"`
	DestOwnerPassword string `json:"destOwnerPassword,omitempty"`
	HasSourcePassword bool   `json:"hasSourcePassword"`
	HasDestPassword   bool   `json:"hasDestPassword"`
	SourcePath        string `json:"sourcePath"`
	CurrentPath       string `json:"currentPath"`
	Revision          int    `json:"revision"`
	PadesLevel        string `json:"padesLevel"`
	Sha256Hex         string `json:"sha256Hex"`
}

type EnvelopeSigner struct {
	ID           string  `json:"id"`
	EnvelopeID   string  `json:"envelopeId"`
	MockPkiID    string  `json:"mockPkiId"`
	DisplayName  string  `json:"displayName"`
	CertCN       string  `json:"certCn"`
	KeyType      string  `json:"keyType"`
	Email        string  `json:"email"`
	SigningOrder int     `json:"signingOrder"`
	Color        string  `json:"color"`
	Status       string  `json:"status"` // PENDING | SIGNED | SKIPPED
	SignedAt     *string `json:"signedAt,omitempty"`
}

type SigningStep struct {
	SigningOrder   int    `json:"signingOrder"`
	QuorumRequired int    `json:"quorumRequired"`
	TotalSigners   int    `json:"totalSigners"`
	SignedCount    int    `json:"signedCount"`
	SkippedCount   int    `json:"skippedCount"`
	Status         string `json:"status"` // PENDING | ACTIVE | SATISFIED
}

type DocumentField struct {
	ID          string          `json:"id"`
	EnvelopeID  string          `json:"envelopeId"`
	DocumentID  string          `json:"documentId"`
	SignerID    string          `json:"signerId,omitempty"`
	QuorumOrder int             `json:"quorumOrder,omitempty"`
	SlotIndex   int             `json:"slotIndex,omitempty"`
	FieldName   string          `json:"fieldName"`
	FieldKind   string          `json:"fieldKind"` // SIGNATURE | TEXT | IMAGE | CHECKBOX | RADIO | DROPDOWN | CFR_PART_21_SIGNATURE
	Page        int             `json:"page"`
	X           float64         `json:"x"`
	Y           float64         `json:"y"`
	Width       float64         `json:"width"`
	Height      float64         `json:"height"`
	ConfigJSON  json.RawMessage `json:"config"`
	ValueJSON   json.RawMessage `json:"value,omitempty"`
	Signed      bool            `json:"signed"`
}

type EnvelopeEvent struct {
	ID          int64           `json:"id"`
	EnvelopeID  string          `json:"envelopeId"`
	EventType   string          `json:"eventType"`
	Actor       string          `json:"actor"`
	DetailsJSON json.RawMessage `json:"details,omitempty"`
	CreatedAt   string          `json:"createdAt"`
}

type EnvelopeSummary struct {
	Envelope
	Documents      []EnvelopeDocument `json:"documents"`
	Signers        []EnvelopeSigner   `json:"signers"`
	SigningSteps   []SigningStep      `json:"signingSteps"`
	FieldCount     int                `json:"fieldCount"`
	HasEncryption  bool               `json:"hasEncryption"`
	EligibleOrders []int              `json:"eligibleOrders"`
}

type EnvelopeDetail struct {
	Envelope
	Documents         []EnvelopeDocument `json:"documents"`
	Signers           []EnvelopeSigner   `json:"signers"`
	SigningSteps      []SigningStep      `json:"signingSteps"`
	EligibleSignerIDs []string           `json:"eligibleSignerIds"`
	Fields            []DocumentField    `json:"fields"`
	Events            []EnvelopeEvent    `json:"events"`
}

type DashboardStats struct {
	Total       int `json:"total"`
	Draft       int `json:"draft"`
	InProgress  int `json:"inProgress"`
	Completed   int `json:"completed"`
	TotalDocs   int `json:"totalDocs"`
	BltaSecured int `json:"bltaSecured"`
}

type DashboardResponse struct {
	Stats     DashboardStats    `json:"stats"`
	Envelopes []EnvelopeSummary `json:"envelopes"`
}

// Open initializes SQLite database at dbPath and applies migrations.
func Open(dbPath string) (*Store, error) {
	if err := os.MkdirAll(filepath.Dir(dbPath), 0o755); err != nil {
		return nil, fmt.Errorf("create db dir: %w", err)
	}

	dsn := fmt.Sprintf("file:%s?_pragma=journal_mode(WAL)&_pragma=foreign_keys(ON)&_pragma=busy_timeout(5000)", dbPath)
	sqlDB, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("open sqlite: %w", err)
	}
	sqlDB.SetMaxOpenConns(1)

	s := &Store{db: sqlDB}
	if err := s.migrate(); err != nil {
		_ = sqlDB.Close()
		return nil, err
	}
	return s, nil
}

func (s *Store) Close() error {
	return s.db.Close()
}

func (s *Store) migrate() error {
	schema := `
CREATE TABLE IF NOT EXISTS envelopes (
	id TEXT PRIMARY KEY,
	title TEXT NOT NULL,
	status TEXT NOT NULL,
	pades_level TEXT NOT NULL,
	coc_path TEXT NOT NULL DEFAULT '',
	coc_pades_level TEXT NOT NULL DEFAULT '',
	error_message TEXT NOT NULL DEFAULT '',
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL,
	completed_at TEXT
);

CREATE TABLE IF NOT EXISTS envelope_documents (
	id TEXT PRIMARY KEY,
	envelope_id TEXT NOT NULL REFERENCES envelopes(id) ON DELETE CASCADE,
	doc_order INTEGER NOT NULL,
	filename TEXT NOT NULL,
	page_count INTEGER NOT NULL DEFAULT 1,
	source_password TEXT NOT NULL DEFAULT '',
	dest_user_password TEXT NOT NULL DEFAULT '',
	dest_owner_password TEXT NOT NULL DEFAULT '',
	source_path TEXT NOT NULL,
	current_path TEXT NOT NULL,
	revision INTEGER NOT NULL DEFAULT 0,
	pades_level TEXT NOT NULL DEFAULT 'NONE',
	sha256_hex TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS envelope_signers (
	id TEXT PRIMARY KEY,
	envelope_id TEXT NOT NULL REFERENCES envelopes(id) ON DELETE CASCADE,
	mock_pki_id TEXT NOT NULL,
	display_name TEXT NOT NULL,
	cert_cn TEXT NOT NULL,
	key_type TEXT NOT NULL,
	email TEXT NOT NULL,
	signing_order INTEGER NOT NULL,
	color TEXT NOT NULL,
	status TEXT NOT NULL DEFAULT 'PENDING',
	signed_at TEXT
);

CREATE TABLE IF NOT EXISTS envelope_signing_steps (
	envelope_id TEXT NOT NULL REFERENCES envelopes(id) ON DELETE CASCADE,
	signing_order INTEGER NOT NULL,
	quorum_required INTEGER NOT NULL DEFAULT 0,
	PRIMARY KEY (envelope_id, signing_order)
);

CREATE TABLE IF NOT EXISTS document_fields (
	id TEXT PRIMARY KEY,
	envelope_id TEXT NOT NULL REFERENCES envelopes(id) ON DELETE CASCADE,
	document_id TEXT NOT NULL REFERENCES envelope_documents(id) ON DELETE CASCADE,
	signer_id TEXT REFERENCES envelope_signers(id) ON DELETE SET NULL,
	quorum_order INTEGER NOT NULL DEFAULT 0,
	slot_index INTEGER NOT NULL DEFAULT 0,
	field_name TEXT NOT NULL,
	field_kind TEXT NOT NULL,
	page INTEGER NOT NULL DEFAULT 1,
	x REAL NOT NULL,
	y REAL NOT NULL,
	width REAL NOT NULL,
	height REAL NOT NULL,
	config_json TEXT NOT NULL DEFAULT '{}',
	value_json TEXT NOT NULL DEFAULT 'null',
	signed INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS envelope_events (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	envelope_id TEXT NOT NULL REFERENCES envelopes(id) ON DELETE CASCADE,
	event_type TEXT NOT NULL,
	actor TEXT NOT NULL,
	details_json TEXT NOT NULL DEFAULT '{}',
	created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_docs_env ON envelope_documents(envelope_id, doc_order);
CREATE INDEX IF NOT EXISTS idx_signers_env ON envelope_signers(envelope_id, signing_order);
CREATE INDEX IF NOT EXISTS idx_fields_env ON document_fields(envelope_id, document_id);
CREATE INDEX IF NOT EXISTS idx_events_env ON envelope_events(envelope_id, id);
`
	if _, err := s.db.Exec(schema); err != nil {
		return err
	}
	return s.migrateDocumentFieldsQuorumColumns()
}

func (s *Store) migrateDocumentFieldsQuorumColumns() error {
	rows, err := s.db.Query(`PRAGMA table_info(document_fields)`)
	if err != nil {
		return err
	}
	hasQuorumOrder := false
	for rows.Next() {
		var cid int
		var name, ctype string
		var notnull int
		var dflt sql.NullString
		var pk int
		if err := rows.Scan(&cid, &name, &ctype, &notnull, &dflt, &pk); err != nil {
			_ = rows.Close()
			return err
		}
		if name == "quorum_order" {
			hasQuorumOrder = true
		}
	}
	if err := rows.Err(); err != nil {
		_ = rows.Close()
		return err
	}
	_ = rows.Close()

	if hasQuorumOrder {
		return nil
	}

	// Rebuild document_fields with nullable signer_id and quorum_order/slot_index columns.
	if _, err := s.db.Exec(`PRAGMA foreign_keys = OFF`); err != nil {
		return err
	}
	defer func() { _, _ = s.db.Exec(`PRAGMA foreign_keys = ON`) }()

	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	stmts := []string{
		`CREATE TABLE document_fields_v2 (
			id TEXT PRIMARY KEY,
			envelope_id TEXT NOT NULL REFERENCES envelopes(id) ON DELETE CASCADE,
			document_id TEXT NOT NULL REFERENCES envelope_documents(id) ON DELETE CASCADE,
			signer_id TEXT REFERENCES envelope_signers(id) ON DELETE SET NULL,
			quorum_order INTEGER NOT NULL DEFAULT 0,
			slot_index INTEGER NOT NULL DEFAULT 0,
			field_name TEXT NOT NULL,
			field_kind TEXT NOT NULL,
			page INTEGER NOT NULL DEFAULT 1,
			x REAL NOT NULL,
			y REAL NOT NULL,
			width REAL NOT NULL,
			height REAL NOT NULL,
			config_json TEXT NOT NULL DEFAULT '{}',
			value_json TEXT NOT NULL DEFAULT 'null',
			signed INTEGER NOT NULL DEFAULT 0
		)`,
		`INSERT INTO document_fields_v2 (id, envelope_id, document_id, signer_id, quorum_order, slot_index, field_name, field_kind, page, x, y, width, height, config_json, value_json, signed)
		 SELECT id, envelope_id, document_id, signer_id, 0, 0, field_name, field_kind, page, x, y, width, height, config_json, value_json, signed FROM document_fields`,
		`DROP TABLE document_fields`,
		`ALTER TABLE document_fields_v2 RENAME TO document_fields`,
		`CREATE INDEX IF NOT EXISTS idx_fields_env ON document_fields(envelope_id, document_id)`,
	}
	for _, st := range stmts {
		if _, err := tx.Exec(st); err != nil {
			return fmt.Errorf("migrate document_fields: %w", err)
		}
	}
	return tx.Commit()
}

func nowISO() string {
	return time.Now().UTC().Format(time.RFC3339)
}

func (s *Store) CreateEnvelope(ctx context.Context, env Envelope) error {
	now := nowISO()
	if env.CreatedAt == "" {
		env.CreatedAt = now
	}
	env.UpdatedAt = now
	_, err := s.db.ExecContext(ctx,
		`INSERT INTO envelopes (id, title, status, pades_level, coc_path, coc_pades_level, error_message, created_at, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		env.ID, env.Title, env.Status, env.PadesLevel, env.CocPath, env.CocPadesLevel, env.ErrorMessage, env.CreatedAt, env.UpdatedAt,
	)
	return err
}

func (s *Store) UpdateEnvelopeState(ctx context.Context, id, status, padesLevel, errMsg string) error {
	_, err := s.db.ExecContext(ctx,
		`UPDATE envelopes SET status = ?, pades_level = ?, error_message = ?, updated_at = ? WHERE id = ?`,
		status, padesLevel, errMsg, nowISO(), id,
	)
	return err
}

func (s *Store) UpdateEnvelopeTitle(ctx context.Context, id, title string) error {
	_, err := s.db.ExecContext(ctx,
		`UPDATE envelopes SET title = ?, updated_at = ? WHERE id = ?`,
		title, nowISO(), id,
	)
	return err
}

func (s *Store) MarkEnvelopeCompleted(ctx context.Context, id, cocPath, cocPadesLevel string) error {
	now := nowISO()
	_, err := s.db.ExecContext(ctx,
		`UPDATE envelopes SET status = 'COMPLETED', pades_level = 'B-LTA', coc_path = ?, coc_pades_level = ?, error_message = '', completed_at = ?, updated_at = ? WHERE id = ?`,
		cocPath, cocPadesLevel, now, now, id,
	)
	return err
}

func (s *Store) AddDocument(ctx context.Context, doc EnvelopeDocument) error {
	_, err := s.db.ExecContext(ctx,
		`INSERT INTO envelope_documents (id, envelope_id, doc_order, filename, page_count, source_password, dest_user_password, dest_owner_password, source_path, current_path, revision, pades_level, sha256_hex)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		doc.ID, doc.EnvelopeID, doc.DocOrder, doc.Filename, doc.PageCount,
		doc.SourcePassword, doc.DestUserPassword, doc.DestOwnerPassword,
		doc.SourcePath, doc.CurrentPath, doc.Revision, doc.PadesLevel, doc.Sha256Hex,
	)
	if err != nil {
		return err
	}
	_, _ = s.db.ExecContext(ctx, `UPDATE envelopes SET updated_at = ? WHERE id = ?`, nowISO(), doc.EnvelopeID)
	return nil
}

func (s *Store) UpdateDocumentPasswords(ctx context.Context, envID, docID, sourcePw, destUserPw, destOwnerPw string) error {
	res, err := s.db.ExecContext(ctx,
		`UPDATE envelope_documents SET source_password = ?, dest_user_password = ?, dest_owner_password = ? WHERE id = ? AND envelope_id = ?`,
		sourcePw, destUserPw, destOwnerPw, docID, envID,
	)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return sql.ErrNoRows
	}
	_, _ = s.db.ExecContext(ctx, `UPDATE envelopes SET updated_at = ? WHERE id = ?`, nowISO(), envID)
	return nil
}

func (s *Store) UpdateDocumentRevision(ctx context.Context, docID, currentPath string, revision int, padesLevel, sha256Hex string) error {
	_, err := s.db.ExecContext(ctx,
		`UPDATE envelope_documents SET current_path = ?, revision = ?, pades_level = ?, sha256_hex = ? WHERE id = ?`,
		currentPath, revision, padesLevel, sha256Hex, docID,
	)
	return err
}

func (s *Store) DeleteDocument(ctx context.Context, envID, docID string) error {
	res, err := s.db.ExecContext(ctx, `DELETE FROM envelope_documents WHERE id = ? AND envelope_id = ?`, docID, envID)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return sql.ErrNoRows
	}
	_, _ = s.db.ExecContext(ctx, `UPDATE envelopes SET updated_at = ? WHERE id = ?`, nowISO(), envID)
	return nil
}

func (s *Store) ReplaceSigners(ctx context.Context, envID string, signers []EnvelopeSigner, stepQuorums map[int]int) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	if _, err := tx.ExecContext(ctx, `DELETE FROM envelope_signing_steps WHERE envelope_id = ?`, envID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM envelope_signers WHERE envelope_id = ?`, envID); err != nil {
		return err
	}

	stmt, err := tx.PrepareContext(ctx,
		`INSERT INTO envelope_signers (id, envelope_id, mock_pki_id, display_name, cert_cn, key_type, email, signing_order, color, status, signed_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
	if err != nil {
		return err
	}
	defer stmt.Close()

	for _, sg := range signers {
		status := sg.Status
		if status == "" {
			status = "PENDING"
		}
		if _, err := stmt.ExecContext(ctx,
			sg.ID, envID, sg.MockPkiID, sg.DisplayName, sg.CertCN, sg.KeyType, sg.Email, sg.SigningOrder, sg.Color, status, sg.SignedAt,
		); err != nil {
			return err
		}
	}

	if len(stepQuorums) > 0 {
		stepStmt, err := tx.PrepareContext(ctx,
			`INSERT INTO envelope_signing_steps (envelope_id, signing_order, quorum_required) VALUES (?, ?, ?)`)
		if err != nil {
			return err
		}
		defer stepStmt.Close()
		for order, q := range stepQuorums {
			if _, err := stepStmt.ExecContext(ctx, envID, order, q); err != nil {
				return err
			}
		}
	}

	if _, err := tx.ExecContext(ctx, `UPDATE envelopes SET updated_at = ? WHERE id = ?`, nowISO(), envID); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) ReplaceFields(ctx context.Context, envID string, fields []DocumentField) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()

	if _, err := tx.ExecContext(ctx, `DELETE FROM document_fields WHERE envelope_id = ?`, envID); err != nil {
		return err
	}

	stmt, err := tx.PrepareContext(ctx,
		`INSERT INTO document_fields (id, envelope_id, document_id, signer_id, quorum_order, slot_index, field_name, field_kind, page, x, y, width, height, config_json, value_json, signed)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
	if err != nil {
		return err
	}
	defer stmt.Close()

	for _, f := range fields {
		cfg := string(f.ConfigJSON)
		if cfg == "" {
			cfg = "{}"
		}
		val := string(f.ValueJSON)
		if val == "" {
			val = "null"
		}
		signedInt := 0
		if f.Signed {
			signedInt = 1
		}
		signerNull := sql.NullString{String: f.SignerID, Valid: f.SignerID != ""}
		if _, err := stmt.ExecContext(ctx,
			f.ID, envID, f.DocumentID, signerNull, f.QuorumOrder, f.SlotIndex, f.FieldName, f.FieldKind,
			f.Page, f.X, f.Y, f.Width, f.Height, cfg, val, signedInt,
		); err != nil {
			return err
		}
	}

	if _, err := tx.ExecContext(ctx, `UPDATE envelopes SET updated_at = ? WHERE id = ?`, nowISO(), envID); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) MarkFieldSigned(ctx context.Context, fieldID string, valueJSON json.RawMessage) error {
	val := string(valueJSON)
	if val == "" {
		val = "null"
	}
	_, err := s.db.ExecContext(ctx,
		`UPDATE document_fields SET value_json = ?, signed = 1 WHERE id = ?`,
		val, fieldID,
	)
	return err
}

func (s *Store) MarkFieldSignedBySigner(ctx context.Context, fieldID, signerID string, valueJSON json.RawMessage) error {
	val := string(valueJSON)
	if val == "" {
		val = "null"
	}
	if signerID == "" {
		return s.MarkFieldSigned(ctx, fieldID, valueJSON)
	}
	_, err := s.db.ExecContext(ctx,
		`UPDATE document_fields SET signer_id = ?, value_json = ?, signed = 1 WHERE id = ?`,
		signerID, val, fieldID,
	)
	return err
}

func (s *Store) MarkSignerSigned(ctx context.Context, signerID string) error {
	now := nowISO()
	_, err := s.db.ExecContext(ctx,
		`UPDATE envelope_signers SET status = 'SIGNED', signed_at = ? WHERE id = ?`,
		now, signerID,
	)
	return err
}

func (s *Store) MarkStepRemainingSignersSkipped(ctx context.Context, envID string, signingOrder int) ([]string, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT display_name FROM envelope_signers WHERE envelope_id = ? AND signing_order = ? AND status = 'PENDING' ORDER BY id ASC`,
		envID, signingOrder,
	)
	if err != nil {
		return nil, err
	}
	var skipped []string
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			_ = rows.Close()
			return nil, err
		}
		skipped = append(skipped, name)
	}
	if err := rows.Err(); err != nil {
		_ = rows.Close()
		return nil, err
	}
	_ = rows.Close()

	if len(skipped) == 0 {
		return nil, nil
	}
	if _, err := s.db.ExecContext(ctx,
		`UPDATE envelope_signers SET status = 'SKIPPED' WHERE envelope_id = ? AND signing_order = ? AND status = 'PENDING'`,
		envID, signingOrder,
	); err != nil {
		return nil, err
	}
	return skipped, nil
}

func (s *Store) InsertEvent(ctx context.Context, envID, eventType, actor string, details any) error {
	raw, _ := json.Marshal(details)
	if len(raw) == 0 {
		raw = []byte("{}")
	}
	_, err := s.db.ExecContext(ctx,
		`INSERT INTO envelope_events (envelope_id, event_type, actor, details_json, created_at) VALUES (?, ?, ?, ?, ?)`,
		envID, eventType, actor, string(raw), nowISO(),
	)
	return err
}

func (s *Store) DeleteEnvelope(ctx context.Context, envID string) error {
	res, err := s.db.ExecContext(ctx, `DELETE FROM envelopes WHERE id = ?`, envID)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return sql.ErrNoRows
	}
	return nil
}

func (s *Store) GetDocument(ctx context.Context, envID, docID string) (EnvelopeDocument, error) {
	row := s.db.QueryRowContext(ctx,
		`SELECT id, envelope_id, doc_order, filename, page_count, source_password, dest_user_password, dest_owner_password, source_path, current_path, revision, pades_level, sha256_hex
		 FROM envelope_documents WHERE id = ? AND envelope_id = ?`, docID, envID)
	return scanDocument(row)
}

func (s *Store) GetEnvelopeDetail(ctx context.Context, envID string) (*EnvelopeDetail, error) {
	row := s.db.QueryRowContext(ctx,
		`SELECT id, title, status, pades_level, coc_path, coc_pades_level, error_message, created_at, updated_at, completed_at
		 FROM envelopes WHERE id = ?`, envID)
	env, err := scanEnvelope(row)
	if err != nil {
		return nil, err
	}

	docs, err := s.listDocuments(ctx, envID, true)
	if err != nil {
		return nil, err
	}
	signers, err := s.listSigners(ctx, envID)
	if err != nil {
		return nil, err
	}
	stepQuorums, err := s.listStepQuorums(ctx, envID)
	if err != nil {
		return nil, err
	}
	fields, err := s.listFields(ctx, envID)
	if err != nil {
		return nil, err
	}
	events, err := s.listEvents(ctx, envID)
	if err != nil {
		return nil, err
	}

	steps := ComputeSigningSteps(signers, stepQuorums)
	eligibleIDs := ComputeEligibleSignerIDs(signers, steps)

	return &EnvelopeDetail{
		Envelope:          env,
		Documents:         docs,
		Signers:           signers,
		SigningSteps:      steps,
		EligibleSignerIDs: eligibleIDs,
		Fields:            fields,
		Events:            events,
	}, nil
}

// GetEnvelopeDetailInternal returns full detail including stored passwords for backend orchestration.
func (s *Store) GetEnvelopeDetailInternal(ctx context.Context, envID string) (*EnvelopeDetail, error) {
	row := s.db.QueryRowContext(ctx,
		`SELECT id, title, status, pades_level, coc_path, coc_pades_level, error_message, created_at, updated_at, completed_at
		 FROM envelopes WHERE id = ?`, envID)
	env, err := scanEnvelope(row)
	if err != nil {
		return nil, err
	}

	docs, err := s.listDocuments(ctx, envID, false)
	if err != nil {
		return nil, err
	}
	signers, err := s.listSigners(ctx, envID)
	if err != nil {
		return nil, err
	}
	stepQuorums, err := s.listStepQuorums(ctx, envID)
	if err != nil {
		return nil, err
	}
	fields, err := s.listFields(ctx, envID)
	if err != nil {
		return nil, err
	}
	events, err := s.listEvents(ctx, envID)
	if err != nil {
		return nil, err
	}

	steps := ComputeSigningSteps(signers, stepQuorums)

	return &EnvelopeDetail{
		Envelope:          env,
		Documents:         docs,
		Signers:           signers,
		SigningSteps:      steps,
		EligibleSignerIDs: ComputeEligibleSignerIDs(signers, steps),
		Fields:            fields,
		Events:            events,
	}, nil
}

func (s *Store) ListDashboard(ctx context.Context) (*DashboardResponse, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT id, title, status, pades_level, coc_path, coc_pades_level, error_message, created_at, updated_at, completed_at
		 FROM envelopes ORDER BY updated_at DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var envs []Envelope
	for rows.Next() {
		env, err := scanEnvelope(rows)
		if err != nil {
			return nil, err
		}
		envs = append(envs, env)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	stats := DashboardStats{}
	summaries := make([]EnvelopeSummary, 0, len(envs))
	for _, env := range envs {
		stats.Total++
		switch env.Status {
		case "DRAFT":
			stats.Draft++
		case "IN_PROGRESS":
			stats.InProgress++
		case "COMPLETED":
			stats.Completed++
		}
		if env.PadesLevel == "B-LTA" {
			stats.BltaSecured++
		}

		docs, err := s.listDocuments(ctx, env.ID, true)
		if err != nil {
			return nil, err
		}
		stats.TotalDocs += len(docs)

		signers, err := s.listSigners(ctx, env.ID)
		if err != nil {
			return nil, err
		}
		stepQuorums, err := s.listStepQuorums(ctx, env.ID)
		if err != nil {
			return nil, err
		}
		steps := ComputeSigningSteps(signers, stepQuorums)

		var fieldCount int
		_ = s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM document_fields WHERE envelope_id = ?`, env.ID).Scan(&fieldCount)

		hasEnc := false
		for _, d := range docs {
			if d.HasSourcePassword || d.HasDestPassword {
				hasEnc = true
				break
			}
		}

		var eligibleOrders []int
		seen := map[int]bool{}
		eligibleIDs := ComputeEligibleSignerIDs(signers, steps)
		eligSet := map[string]bool{}
		for _, id := range eligibleIDs {
			eligSet[id] = true
		}
		for _, sg := range signers {
			if eligSet[sg.ID] && !seen[sg.SigningOrder] {
				seen[sg.SigningOrder] = true
				eligibleOrders = append(eligibleOrders, sg.SigningOrder)
			}
		}
		if eligibleOrders == nil {
			eligibleOrders = []int{}
		}

		summaries = append(summaries, EnvelopeSummary{
			Envelope:       env,
			Documents:      docs,
			Signers:        signers,
			SigningSteps:   steps,
			FieldCount:     fieldCount,
			HasEncryption:  hasEnc,
			EligibleOrders: eligibleOrders,
		})
	}

	return &DashboardResponse{
		Stats:     stats,
		Envelopes: summaries,
	}, nil
}

// ComputeSigningSteps groups signers by signingOrder and computes quorum progress and status per step.
func ComputeSigningSteps(signers []EnvelopeSigner, stepQuorums map[int]int) []SigningStep {
	if len(signers) == 0 {
		return []SigningStep{}
	}
	byOrder := map[int][]EnvelopeSigner{}
	var orders []int
	for _, sg := range signers {
		if _, exists := byOrder[sg.SigningOrder]; !exists {
			orders = append(orders, sg.SigningOrder)
		}
		byOrder[sg.SigningOrder] = append(byOrder[sg.SigningOrder], sg)
	}
	sort.Ints(orders)

	steps := make([]SigningStep, 0, len(orders))
	foundActive := false
	for _, ord := range orders {
		group := byOrder[ord]
		total := len(group)
		q := stepQuorums[ord]
		if q <= 0 || q > total {
			q = total
		}
		signed := 0
		skipped := 0
		for _, sg := range group {
			switch sg.Status {
			case "SIGNED":
				signed++
			case "SKIPPED":
				skipped++
			}
		}
		status := "PENDING"
		if signed >= q {
			status = "SATISFIED"
		} else if !foundActive {
			status = "ACTIVE"
			foundActive = true
		}
		steps = append(steps, SigningStep{
			SigningOrder:   ord,
			QuorumRequired: q,
			TotalSigners:   total,
			SignedCount:    signed,
			SkippedCount:   skipped,
			Status:         status,
		})
	}
	return steps
}

// ComputeEligibleSignerIDs returns IDs of all PENDING signers in the first unsatisfied signing step.
func ComputeEligibleSignerIDs(signers []EnvelopeSigner, steps []SigningStep) []string {
	activeOrder := -1
	for _, st := range steps {
		if st.Status == "ACTIVE" {
			activeOrder = st.SigningOrder
			break
		}
	}
	if activeOrder == -1 {
		return []string{}
	}
	var out []string
	for _, sg := range signers {
		if sg.Status == "PENDING" && sg.SigningOrder == activeOrder {
			out = append(out, sg.ID)
		}
	}
	if out == nil {
		return []string{}
	}
	return out
}

func (s *Store) listStepQuorums(ctx context.Context, envID string) (map[int]int, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT signing_order, quorum_required FROM envelope_signing_steps WHERE envelope_id = ?`, envID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := map[int]int{}
	for rows.Next() {
		var order, q int
		if err := rows.Scan(&order, &q); err != nil {
			return nil, err
		}
		out[order] = q
	}
	return out, rows.Err()
}

func (s *Store) listDocuments(ctx context.Context, envID string, redactPasswords bool) ([]EnvelopeDocument, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT id, envelope_id, doc_order, filename, page_count, source_password, dest_user_password, dest_owner_password, source_path, current_path, revision, pades_level, sha256_hex
		 FROM envelope_documents WHERE envelope_id = ? ORDER BY doc_order ASC`, envID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []EnvelopeDocument{}
	for rows.Next() {
		doc, err := scanDocument(rows)
		if err != nil {
			return nil, err
		}
		if redactPasswords {
			doc.SourcePassword = ""
			doc.DestUserPassword = ""
			doc.DestOwnerPassword = ""
		}
		out = append(out, doc)
	}
	return out, rows.Err()
}

func (s *Store) listSigners(ctx context.Context, envID string) ([]EnvelopeSigner, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT id, envelope_id, mock_pki_id, display_name, cert_cn, key_type, email, signing_order, color, status, signed_at
		 FROM envelope_signers WHERE envelope_id = ? ORDER BY signing_order ASC, id ASC`, envID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []EnvelopeSigner{}
	for rows.Next() {
		var sg EnvelopeSigner
		var signedAt sql.NullString
		if err := rows.Scan(&sg.ID, &sg.EnvelopeID, &sg.MockPkiID, &sg.DisplayName, &sg.CertCN, &sg.KeyType, &sg.Email, &sg.SigningOrder, &sg.Color, &sg.Status, &signedAt); err != nil {
			return nil, err
		}
		if signedAt.Valid {
			v := signedAt.String
			sg.SignedAt = &v
		}
		out = append(out, sg)
	}
	return out, rows.Err()
}

func (s *Store) listFields(ctx context.Context, envID string) ([]DocumentField, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT id, envelope_id, document_id, signer_id, quorum_order, slot_index, field_name, field_kind, page, x, y, width, height, config_json, value_json, signed
		 FROM document_fields WHERE envelope_id = ? ORDER BY page ASC, y ASC, x ASC`, envID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []DocumentField{}
	for rows.Next() {
		var f DocumentField
		var signerNull sql.NullString
		var cfgStr, valStr string
		var signedInt int
		if err := rows.Scan(&f.ID, &f.EnvelopeID, &f.DocumentID, &signerNull, &f.QuorumOrder, &f.SlotIndex, &f.FieldName, &f.FieldKind, &f.Page, &f.X, &f.Y, &f.Width, &f.Height, &cfgStr, &valStr, &signedInt); err != nil {
			return nil, err
		}
		if signerNull.Valid {
			f.SignerID = signerNull.String
		}
		f.ConfigJSON = json.RawMessage(cfgStr)
		if valStr != "" && valStr != "null" {
			f.ValueJSON = json.RawMessage(valStr)
		}
		f.Signed = signedInt == 1
		out = append(out, f)
	}
	return out, rows.Err()
}

func (s *Store) listEvents(ctx context.Context, envID string) ([]EnvelopeEvent, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT id, envelope_id, event_type, actor, details_json, created_at
		 FROM envelope_events WHERE envelope_id = ? ORDER BY id ASC`, envID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []EnvelopeEvent{}
	for rows.Next() {
		var ev EnvelopeEvent
		var detailsStr string
		if err := rows.Scan(&ev.ID, &ev.EnvelopeID, &ev.EventType, &ev.Actor, &detailsStr, &ev.CreatedAt); err != nil {
			return nil, err
		}
		ev.DetailsJSON = json.RawMessage(detailsStr)
		out = append(out, ev)
	}
	return out, rows.Err()
}

type scanner interface {
	Scan(dest ...any) error
}

func scanEnvelope(r scanner) (Envelope, error) {
	var env Envelope
	var completed sql.NullString
	err := r.Scan(&env.ID, &env.Title, &env.Status, &env.PadesLevel, &env.CocPath, &env.CocPadesLevel, &env.ErrorMessage, &env.CreatedAt, &env.UpdatedAt, &completed)
	if err != nil {
		return Envelope{}, err
	}
	if completed.Valid {
		v := completed.String
		env.CompletedAt = &v
	}
	return env, nil
}

func scanDocument(r scanner) (EnvelopeDocument, error) {
	var doc EnvelopeDocument
	err := r.Scan(
		&doc.ID, &doc.EnvelopeID, &doc.DocOrder, &doc.Filename, &doc.PageCount,
		&doc.SourcePassword, &doc.DestUserPassword, &doc.DestOwnerPassword,
		&doc.SourcePath, &doc.CurrentPath, &doc.Revision, &doc.PadesLevel, &doc.Sha256Hex,
	)
	if err != nil {
		return EnvelopeDocument{}, err
	}
	doc.HasSourcePassword = doc.SourcePassword != ""
	doc.HasDestPassword = doc.DestUserPassword != "" || doc.DestOwnerPassword != ""
	return doc, nil
}
