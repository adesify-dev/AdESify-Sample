package adesify

import (
	"encoding/json"
	"strings"
	"testing"

	"adesify-signing-portal/internal/db"
)

func TestBuildCfrPart21PrepareAndSign(t *testing.T) {
	cfg, _ := json.Marshal(FieldConfig{
		DefaultReason: "Quality Control Approval",
		TimezoneLabel: "EST",
	})

	f := db.DocumentField{
		ID:         "fld-1",
		FieldName:  "CFR_Signature_1",
		FieldKind:  "CFR_PART_21_SIGNATURE",
		Page:       1,
		X:          80,
		Y:          650,
		Width:      255,
		Height:     60,
		ConfigJSON: cfg,
	}

	prep, err := BuildPrepareField(f)
	if err != nil {
		t.Fatalf("BuildPrepareField error: %v", err)
	}
	if prep.FieldType != "SIGNATURE" {
		t.Fatalf("expected SIGNATURE, got %q", prep.FieldType)
	}
	if prep.Placement == nil || prep.Placement.BoxStyle == nil || prep.Placement.BoxStyle.BorderStyle != "dashed" {
		t.Fatalf("expected dashed boxStyle on CFR prepare field")
	}

	signDto, err := BuildSignField(f, FieldSubmission{
		FieldID:     "fld-1",
		ImageBase64: "data:image/png;base64,iVBORw0KGgo=",
		Reason:      "Reviewed and Approved",
	})
	if err != nil {
		t.Fatalf("BuildSignField error: %v", err)
	}
	if signDto.Appearance == nil || len(signDto.Appearance.Images) != 1 || len(signDto.Appearance.Texts) != 3 {
		t.Fatalf("expected 1 image + 3 text layers in CFR appearance, got %+v", signDto.Appearance)
	}
	if signDto.Appearance.Texts[0].Value != "{{cert:cn}}" {
		t.Fatalf("unexpected first text layer: %q", signDto.Appearance.Texts[0].Value)
	}
	if !strings.Contains(signDto.Appearance.Texts[1].Value, "EST") {
		t.Fatalf("expected timezone label EST in date layer, got %q", signDto.Appearance.Texts[1].Value)
	}
	if signDto.Appearance.Texts[2].Value != "Reason: Reviewed and Approved" {
		t.Fatalf("unexpected reason text: %q", signDto.Appearance.Texts[2].Value)
	}
}

func TestBuildPrepareRawFieldTypes(t *testing.T) {
	radioCfg, _ := json.Marshal(FieldConfig{
		Options: []FieldOptionConfig{
			{Label: "Yes", Value: "Yes", Page: 1, X: 100, Y: 200},
			{Label: "No", Value: "No", Page: 1, X: 100, Y: 225},
		},
	})
	dropCfg, _ := json.Marshal(FieldConfig{
		Options: []FieldOptionConfig{
			{Label: "USA", Value: "USA"},
			{Label: "Canada", Value: "Canada"},
		},
	})
	cbCfg, _ := json.Marshal(FieldConfig{LabelText: "I Agree", LabelPosition: "RIGHT"})

	cases := []db.DocumentField{
		{ID: "1", FieldName: "sig1", FieldKind: "SIGNATURE", Page: 1, X: 50, Y: 50, Width: 180, Height: 50},
		{ID: "2", FieldName: "txt1", FieldKind: "TEXT", Page: 1, X: 50, Y: 120, Width: 160, Height: 24},
		{ID: "3", FieldName: "img1", FieldKind: "IMAGE", Page: 1, X: 50, Y: 160, Width: 120, Height: 40},
		{ID: "4", FieldName: "cb1", FieldKind: "CHECKBOX", Page: 1, X: 50, Y: 220, Width: 18, Height: 18, ConfigJSON: cbCfg},
		{ID: "5", FieldName: "rad1", FieldKind: "RADIO", Page: 1, X: 50, Y: 260, ConfigJSON: radioCfg},
		{ID: "6", FieldName: "dd1", FieldKind: "DROPDOWN", Page: 1, X: 50, Y: 320, Width: 140, Height: 26, ConfigJSON: dropCfg},
	}

	for _, c := range cases {
		dto, err := BuildPrepareField(c)
		if err != nil {
			t.Fatalf("kind %s failed: %v", c.FieldKind, err)
		}
		if dto.FieldType != c.FieldKind {
			t.Fatalf("expected %s, got %s", c.FieldKind, dto.FieldType)
		}
		if c.FieldKind == "CHECKBOX" {
			if dto.Label == nil || dto.Label.Text != "I Agree" {
				t.Fatalf("expected checkbox label 'I Agree', got %+v", dto.Label)
			}
			if dto.Placement.Width < 60 {
				t.Fatalf("expected checkbox width expanded to fit label, got %v", dto.Placement.Width)
			}
		}
		if c.FieldKind == "RADIO" {
			for _, opt := range dto.Options {
				if opt.Placement == nil || opt.Placement.Width < 40 {
					t.Fatalf("expected radio option width wide enough for label, got %+v", opt.Placement)
				}
				if opt.Label == nil {
					t.Fatalf("expected radio option label to be set")
				}
			}
		}
	}
}
