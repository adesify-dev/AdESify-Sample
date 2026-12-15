package pki

import (
	"encoding/base64"
	"fmt"
	"os"
	"path/filepath"
)

// SignerProfile describes one of the 4 mock-pki test signers.
type SignerProfile struct {
	ID          string `json:"id"`
	DisplayName string `json:"displayName"`
	CertCN      string `json:"certCn"`
	KeyType     string `json:"keyType"`
	Email       string `json:"email"`
	P12Filename string `json:"p12Filename"`
	Color       string `json:"color"`
	Description string `json:"description"`
}

var mockSigners = []SignerProfile{
	{
		ID:          "signer1",
		DisplayName: "EC Mock Signer 1",
		CertCN:      "EC Mock Signer 1",
		KeyType:     "ECDSA P-256",
		Email:       "signer1@mock-pki.local",
		P12Filename: "signer1.p12",
		Color:       "#2563EB",
		Description: "Valid ECDSA secp256r1 certificate with OCSP + CRL extensions",
	},
	{
		ID:          "signer2",
		DisplayName: "EC Mock Signer 2",
		CertCN:      "EC Mock Signer 2",
		KeyType:     "ECDSA P-256",
		Email:       "signer2@mock-pki.local",
		P12Filename: "signer2.p12",
		Color:       "#0D9488",
		Description: "Valid ECDSA secp256r1 certificate with OCSP + CRL extensions",
	},
	{
		ID:          "signer3",
		DisplayName: "RSA Mock Signer 3",
		CertCN:      "RSA Mock Signer 3",
		KeyType:     "RSA 2048",
		Email:       "signer3@mock-pki.local",
		P12Filename: "signer3.p12",
		Color:       "#7C3AED",
		Description: "Valid RSA 2048-bit certificate with OCSP + CRL extensions",
	},
	{
		ID:          "signer4",
		DisplayName: "RSA Mock Signer 4",
		CertCN:      "RSA Mock Signer 4",
		KeyType:     "RSA 2048",
		Email:       "signer4@mock-pki.local",
		P12Filename: "signer4.p12",
		Color:       "#D97706",
		Description: "Valid RSA 2048-bit certificate with OCSP + CRL extensions",
	},
}

// DefaultP12Password is the fixed password used by adesify-mock-pki keystores.
const DefaultP12Password = "password"

// ListSigners returns all 4 supported mock-pki signer profiles.
func ListSigners() []SignerProfile {
	out := make([]SignerProfile, len(mockSigners))
	copy(out, mockSigners)
	return out
}

// GetSigner looks up a mock-pki signer by ID ("signer1".."signer4").
func GetSigner(id string) (SignerProfile, bool) {
	for _, s := range mockSigners {
		if s.ID == id {
			return s, true
		}
	}
	return SignerProfile{}, false
}

// LoadP12Base64 reads the PKCS#12 keystore for the given mock-pki signer ID and returns Base64 + password.
func LoadP12Base64(certsDir, pkiID string) (string, string, error) {
	prof, ok := GetSigner(pkiID)
	if !ok {
		return "", "", fmt.Errorf("unknown mock-pki signer ID: %q", pkiID)
	}
	p12Path := filepath.Join(certsDir, prof.P12Filename)
	raw, err := os.ReadFile(p12Path)
	if err != nil {
		return "", "", fmt.Errorf("failed to read keystore %s: %w", p12Path, err)
	}
	return base64.StdEncoding.EncodeToString(raw), DefaultP12Password, nil
}

// LoadCocSealP12Base64 reads adesify_pades_engine.p12 if present, otherwise falls back to signer1.p12.
func LoadCocSealP12Base64(certsDir string) (string, string, string, error) {
	enginePath := filepath.Join(certsDir, "adesify_pades_engine.p12")
	if raw, err := os.ReadFile(enginePath); err == nil {
		return base64.StdEncoding.EncodeToString(raw), DefaultP12Password, "AdESify Seal Authority", nil
	}
	b64, pw, err := LoadP12Base64(certsDir, "signer1")
	if err != nil {
		return "", "", "", err
	}
	return b64, pw, "EC Mock Signer 1 (Portal Seal)", nil
}
