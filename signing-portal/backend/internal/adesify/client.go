package adesify

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// Client calls adesify-pades and adesify-mock-pki REST APIs.
type Client struct {
	engineURL  string
	mockPkiURL string
	jwtToken   string
	httpClient *http.Client
}

func NewClient(engineURL, mockPkiURL, jwtToken string) *Client {
	return &Client{
		engineURL:  strings.TrimRight(engineURL, "/"),
		mockPkiURL: strings.TrimRight(mockPkiURL, "/"),
		jwtToken:   strings.TrimSpace(jwtToken),
		httpClient: &http.Client{
			Timeout: 90 * time.Second,
		},
	}
}

func (c *Client) EngineHealth(ctx context.Context) (map[string]any, int, error) {
	return c.doGet(ctx, c.engineURL+"/v1/health", true)
}

func (c *Client) MockPkiHealth(ctx context.Context) (map[string]any, int, error) {
	return c.doGet(ctx, c.mockPkiURL+"/mock-admin/ocsp/status", false)
}

func (c *Client) Prepare(ctx context.Context, req EnvelopeRequestDto) (map[string]any, error) {
	return c.doPost(ctx, c.engineURL+"/v1/pades/prepare", req)
}

func (c *Client) SignDirect(ctx context.Context, req SignPassRequestDto) (map[string]any, error) {
	return c.doPost(ctx, c.engineURL+"/v1/pades/sign-direct", req)
}

func (c *Client) Extend(ctx context.Context, req ExtendRequestDto) (map[string]any, error) {
	return c.doPost(ctx, c.engineURL+"/v1/pades/extend-direct", req)
}

func (c *Client) PrepareCoc(ctx context.Context, req GenerateCocRequestDto) (map[string]any, error) {
	return c.doPost(ctx, c.engineURL+"/v1/pades/prepare-coc", req)
}

func (c *Client) Verify(ctx context.Context, req VerifyRequestDto) (map[string]any, error) {
	return c.doPost(ctx, c.engineURL+"/v1/pades/verify", req)
}

func (c *Client) doGet(ctx context.Context, url string, withAuth bool) (map[string]any, int, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, 0, err
	}
	req.Header.Set("Accept", "application/json")
	if withAuth && c.jwtToken != "" {
		req.Header.Set("Authorization", "Bearer "+c.jwtToken)
		req.Header.Set("X-App-Key", c.jwtToken)
	}

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	var out map[string]any
	if len(body) > 0 {
		_ = json.Unmarshal(body, &out)
	}
	if out == nil {
		out = map[string]any{"raw": string(body)}
	}
	return out, resp.StatusCode, nil
}

func (c *Client) doPost(ctx context.Context, url string, payload any) (map[string]any, error) {
	raw, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("marshal request: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	if c.jwtToken != "" {
		req.Header.Set("Authorization", "Bearer "+c.jwtToken)
		req.Header.Set("X-App-Key", c.jwtToken)
	}

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("request %s failed: %w", url, err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("read response from %s: %w", url, err)
	}

	var parsed map[string]any
	if len(body) > 0 {
		_ = json.Unmarshal(body, &parsed)
	}

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		msg := extractErrorMessage(parsed, body)
		return parsed, fmt.Errorf("adesify-pades %s returned HTTP %d: %s", url, resp.StatusCode, msg)
	}
	return parsed, nil
}

func extractErrorMessage(parsed map[string]any, raw []byte) string {
	if parsed != nil {
		for _, k := range []string{"message", "error", "reason", "detail"} {
			if v, ok := parsed[k]; ok {
				if s, ok := v.(string); ok && s != "" {
					return s
				}
			}
		}
	}
	if len(raw) > 0 {
		s := string(raw)
		if len(s) > 400 {
			s = s[:400] + "..."
		}
		return s
	}
	return "unknown error"
}
