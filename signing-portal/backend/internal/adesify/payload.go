package adesify

import (
	"encoding/json"
	"fmt"
	"math"
	"strconv"
	"strings"

	"adesify-signing-portal/internal/db"
)

// Strict OpenAPI 3.1 DTOs for adesify-pades (fail-on-unknown-properties: true).

type SourceDto struct {
	Path     string `json:"path"`
	Password string `json:"password,omitempty"`
}

type SecurityDto struct {
	OwnerPassword string `json:"ownerPassword,omitempty"`
	UserPassword  string `json:"userPassword,omitempty"`
}

type DestinationDto struct {
	Path     string       `json:"path"`
	Security *SecurityDto `json:"security,omitempty"`
}

type CoordinateAnchorDto struct {
	Type string  `json:"type"`
	Page any     `json:"page,omitempty"`
	X    float64 `json:"x"`
	Y    float64 `json:"y"`
}

type PlacementAlignmentDto struct {
	Horizontal string  `json:"horizontal,omitempty"`
	Vertical   string  `json:"vertical,omitempty"`
	OffsetX    float64 `json:"offsetX,omitempty"`
	OffsetY    float64 `json:"offsetY,omitempty"`
}

type BoxStyleDto struct {
	BackgroundColor string  `json:"backgroundColor,omitempty"`
	BorderColor     string  `json:"borderColor,omitempty"`
	BorderWidth     float64 `json:"borderWidth,omitempty"`
	BorderStyle     string  `json:"borderStyle,omitempty"`
}

type FieldLocationDto struct {
	Width     float64                `json:"width,omitempty"`
	Height    float64                `json:"height,omitempty"`
	Anchor    *CoordinateAnchorDto   `json:"anchor,omitempty"`
	Alignment *PlacementAlignmentDto `json:"alignment,omitempty"`
	BoxStyle  *BoxStyleDto           `json:"boxStyle,omitempty"`
}

type StyleDto struct {
	FontProfile string `json:"fontProfile,omitempty"`
	FontSize    string `json:"fontSize,omitempty"`
	Color       string `json:"color,omitempty"`
}

type AlignmentDto struct {
	Horizontal string   `json:"horizontal,omitempty"`
	Vertical   string   `json:"vertical,omitempty"`
	OffsetX    *float64 `json:"offsetX,omitempty"`
	OffsetY    *float64 `json:"offsetY,omitempty"`
}

type AppearanceImageDto struct {
	Value            string        `json:"value"`
	Fit              string        `json:"fit,omitempty"`
	RemoveBackground *bool         `json:"removeBackground,omitempty"`
	Alignment        *AlignmentDto `json:"alignment,omitempty"`
}

type AppearanceTextDto struct {
	Value     string        `json:"value"`
	Style     *StyleDto     `json:"style,omitempty"`
	Wrap      *bool         `json:"wrap,omitempty"`
	MaxLine   *int          `json:"maxLine,omitempty"`
	Alignment *AlignmentDto `json:"alignment,omitempty"`
}

type AppearanceDto struct {
	Images    []AppearanceImageDto `json:"images,omitempty"`
	Texts     []AppearanceTextDto  `json:"texts,omitempty"`
	Alignment *AlignmentDto        `json:"alignment,omitempty"`
	Style     *StyleDto            `json:"style,omitempty"`
}

type LabelDto struct {
	Text     string    `json:"text,omitempty"`
	Position string    `json:"position,omitempty"`
	Gap      *float64  `json:"gap,omitempty"`
	Style    *StyleDto `json:"style,omitempty"`
}

type OptionDto struct {
	Value     string            `json:"value,omitempty"`
	Label     any               `json:"label,omitempty"` // string for DROPDOWN, *LabelDto for RADIO
	Placement *FieldLocationDto `json:"placement,omitempty"`
}

type FieldDto struct {
	FieldName        string            `json:"fieldName"`
	FieldType        string            `json:"fieldType,omitempty"`
	Placement        *FieldLocationDto `json:"placement,omitempty"`
	Value            any               `json:"value,omitempty"`
	Options          []OptionDto       `json:"options,omitempty"`
	Appearance       *AppearanceDto    `json:"appearance,omitempty"`
	Label            *LabelDto         `json:"label,omitempty"`
	Wrap             *bool             `json:"wrap,omitempty"`
	MaxLine          *int              `json:"maxLine,omitempty"`
	RemoveBackground *bool             `json:"removeBackground,omitempty"`
}

type DocumentConfigDto struct {
	DocumentID          string         `json:"documentId,omitempty"`
	Source              SourceDto      `json:"source"`
	Destination         DestinationDto `json:"destination"`
	LockRemainingFields *bool          `json:"lockRemainingFields,omitempty"`
	Fields              []FieldDto     `json:"fields,omitempty"`
}

type EnvelopeRequestDto struct {
	TestMode    *bool             `json:"testMode,omitempty"`
	DocMdpLevel *int              `json:"docMdpLevel,omitempty"`
	Document    DocumentConfigDto `json:"document"`
}

type SignPassDocumentConfigDto struct {
	DocumentID          string         `json:"documentId,omitempty"`
	Source              SourceDto      `json:"source"`
	Destination         DestinationDto `json:"destination"`
	LockRemainingFields *bool          `json:"lockRemainingFields,omitempty"`
	Fields              []FieldDto     `json:"fields,omitempty"`
}

type SignPassRequestDto struct {
	Document    SignPassDocumentConfigDto `json:"document"`
	P12Base64   string                    `json:"p12Base64"`
	P12Password string                    `json:"p12Password,omitempty"`
	TsaProfile  string                    `json:"tsaProfile,omitempty"`
}

type ExtendDocumentConfigDto struct {
	DocumentID  string         `json:"documentId,omitempty"`
	Source      SourceDto      `json:"source"`
	Destination DestinationDto `json:"destination"`
}

type ExtendRequestDto struct {
	Document           ExtendDocumentConfigDto `json:"document"`
	TargetLevel        string                  `json:"targetLevel,omitempty"`
	RevocationStrategy string                  `json:"revocationStrategy,omitempty"`
	TsaProfile         string                  `json:"tsaProfile,omitempty"`
}

type CocParticipantDto struct {
	Name   string `json:"name"`
	Email  string `json:"email,omitempty"`
	Role   string `json:"role,omitempty"`
	Status string `json:"status"`
}

type CocSessionContextDto struct {
	IPAddress  string `json:"ipAddress,omitempty"`
	Device     string `json:"device,omitempty"`
	AuthMethod string `json:"authMethod,omitempty"`
}

type CocAuditLogDto struct {
	Timestamp       string                `json:"timestamp"`
	Event           string                `json:"event"`
	ParticipantName string                `json:"participantName"`
	ActorName       string                `json:"actorName,omitempty"`
	SessionContext  *CocSessionContextDto `json:"sessionContext,omitempty"`
	CustomDetails   []string              `json:"customDetails,omitempty"`
}

type GenerateCocRequestDto struct {
	EnvelopeID          string              `json:"envelopeId,omitempty"`
	EnvelopeStatus      string              `json:"envelopeStatus,omitempty"`
	SignedDocumentPaths []string            `json:"signedDocumentPaths,omitempty"`
	Participants        []CocParticipantDto `json:"participants,omitempty"`
	AuditLogs           []CocAuditLogDto    `json:"auditLogs,omitempty"`
	DocMdpLevel         *int                `json:"docMdpLevel,omitempty"`
	Destination         DestinationDto      `json:"destination"`
	IconColor           string              `json:"iconColor,omitempty"`
	Fields              []FieldDto          `json:"fields,omitempty"`
}

type VerifyDocumentConfigDto struct {
	DocumentID string    `json:"documentId,omitempty"`
	Source     SourceDto `json:"source"`
}

type VerifyDiagnosticsDto struct {
	IncludeFields bool `json:"includeFields"`
}

type VerifyRequestDto struct {
	Document    VerifyDocumentConfigDto `json:"document"`
	Diagnostics *VerifyDiagnosticsDto   `json:"diagnostics,omitempty"`
}

// FieldConfig captures UI-configured field metadata stored in document_fields.config_json.
type FieldConfig struct {
	// TEXT
	Placeholder string `json:"placeholder,omitempty"`
	Wrap        bool   `json:"wrap,omitempty"`
	MaxLine     int    `json:"maxLine,omitempty"`
	FontSize    string `json:"fontSize,omitempty"`
	FontProfile string `json:"fontProfile,omitempty"`
	Color       string `json:"color,omitempty"`
	// IMAGE
	RemoveBackground bool `json:"removeBackground,omitempty"`
	// CHECKBOX
	LabelText     string `json:"labelText,omitempty"`
	LabelPosition string `json:"labelPosition,omitempty"`
	// DROPDOWN / RADIO
	Options []FieldOptionConfig `json:"options,omitempty"`
	// CFR_PART_21_SIGNATURE
	DefaultReason string `json:"defaultReason,omitempty"`
	TimezoneLabel string `json:"timezoneLabel,omitempty"`
}

type FieldOptionConfig struct {
	Label  string  `json:"label"`
	Value  string  `json:"value"`
	Page   int     `json:"page,omitempty"`
	X      float64 `json:"x,omitempty"`
	Y      float64 `json:"y,omitempty"`
	Width  float64 `json:"width,omitempty"`
	Height float64 `json:"height,omitempty"`
}

// FieldSubmission represents a signer's input for a single field at signing time.
type FieldSubmission struct {
	FieldID     string `json:"fieldId"`
	Value       any    `json:"value,omitempty"`       // string or bool
	ImageBase64 string `json:"imageBase64,omitempty"` // data URI or raw base64 for SIGNATURE / CFR / IMAGE
	Reason      string `json:"reason,omitempty"`      // CFR 21 Part 11 meaning / reason
	TextValue   string `json:"textValue,omitempty"`   // fallback text for SIGNATURE if no image drawn
}

// IsSignatureKind returns true for both raw SIGNATURE and composite CFR_PART_21_SIGNATURE fields.
func IsSignatureKind(kind string) bool {
	k := strings.ToUpper(kind)
	return k == "SIGNATURE" || k == "CFR_PART_21_SIGNATURE"
}

// BuildPrepareField converts a persisted DocumentField into a strict /v1/pades/prepare FieldDto.
func BuildPrepareField(f db.DocumentField) (FieldDto, error) {
	var cfg FieldConfig
	if len(f.ConfigJSON) > 0 {
		_ = json.Unmarshal(f.ConfigJSON, &cfg)
	}

	kind := strings.ToUpper(f.FieldKind)
	dto := FieldDto{
		FieldName: f.FieldName,
	}

	switch kind {
	case "CFR_PART_21_SIGNATURE":
		w := f.Width
		if w <= 0 {
			w = 255
		}
		h := f.Height
		if h <= 0 {
			h = 60
		}
		dto.FieldType = "SIGNATURE"
		dto.Placement = &FieldLocationDto{
			Width:  w,
			Height: h,
			Anchor: &CoordinateAnchorDto{
				Type: "COORDINATE",
				Page: f.Page,
				X:    f.X,
				Y:    f.Y,
			},
			Alignment: &PlacementAlignmentDto{
				Horizontal: "left",
				Vertical:   "top",
				OffsetX:    0,
				OffsetY:    0,
			},
			BoxStyle: &BoxStyleDto{
				BackgroundColor: "#eeeeff",
				BorderWidth:     0.5,
				BorderColor:     "#aaaaaa",
				BorderStyle:     "dashed",
			},
		}
	case "SIGNATURE":
		dto.FieldType = "SIGNATURE"
		dto.Placement = basePlacement(f, 200, 60)
	case "TEXT":
		dto.FieldType = "TEXT"
		dto.Placement = basePlacement(f, 160, 26)
		if cfg.Wrap {
			b := true
			dto.Wrap = &b
		}
		if cfg.MaxLine > 0 {
			m := cfg.MaxLine
			dto.MaxLine = &m
		}
	case "IMAGE":
		dto.FieldType = "IMAGE"
		dto.Placement = basePlacement(f, 150, 55)
		if cfg.RemoveBackground {
			b := true
			dto.RemoveBackground = &b
		}
	case "CHECKBOX":
		dto.FieldType = "CHECKBOX"
		placement := basePlacement(f, 120, 20)
		if cfg.LabelText != "" {
			pos := strings.ToUpper(cfg.LabelPosition)
			if pos != "LEFT" && pos != "RIGHT" {
				pos = "RIGHT"
			}
			// adesify-pades draws the checkbox label inside the widget BBox; ensure width fits box + gap + label.
			minW := math.Ceil(placement.Height*0.8 + 12 + float64(len(cfg.LabelText))*6.5)
			if placement.Width < minW {
				placement.Width = minW
			}
			dto.Label = &LabelDto{
				Text:     cfg.LabelText,
				Position: pos,
			}
		}
		dto.Placement = placement
	case "RADIO":
		dto.FieldType = "RADIO"
		if len(cfg.Options) == 0 {
			return FieldDto{}, fmt.Errorf("radio field %q requires at least 1 option", f.FieldName)
		}
		opts := make([]OptionDto, 0, len(cfg.Options))
		for idx, opt := range cfg.Options {
			pg := opt.Page
			if pg <= 0 {
				pg = f.Page
			}
			ox := opt.X
			oy := opt.Y
			if ox == 0 && oy == 0 {
				ox = f.X
				oy = f.Y + float64(idx*26)
			}
			oh := opt.Height
			if oh <= 0 {
				oh = 20
			}
			ow := opt.Width
			if ow <= 0 {
				ow = 90
			}
			lbl := strings.TrimSpace(opt.Label)
			if lbl == "" {
				lbl = opt.Value
			}
			if lbl != "" {
				// adesify-pades draws the radio option label inside the option widget BBox; ensure width fits circle + gap + label.
				minW := math.Ceil(oh*0.8 + 12 + float64(len(lbl))*6.5)
				if ow < minW {
					ow = minW
				}
			}
			opts = append(opts, OptionDto{
				Value: opt.Value,
				Label: &LabelDto{Text: lbl, Position: "RIGHT"},
				Placement: &FieldLocationDto{
					Width:  ow,
					Height: oh,
					Anchor: &CoordinateAnchorDto{
						Type: "COORDINATE",
						Page: pg,
						X:    ox,
						Y:    oy,
					},
					Alignment: &PlacementAlignmentDto{
						Horizontal: "left",
						Vertical:   "top",
					},
				},
			})
		}
		dto.Options = opts
	case "DROPDOWN":
		dto.FieldType = "DROPDOWN"
		dto.Placement = basePlacement(f, 160, 28)
		if len(cfg.Options) == 0 {
			return FieldDto{}, fmt.Errorf("dropdown field %q requires at least 1 option", f.FieldName)
		}
		opts := make([]OptionDto, 0, len(cfg.Options))
		for _, opt := range cfg.Options {
			lbl := opt.Label
			if lbl == "" {
				lbl = opt.Value
			}
			opts = append(opts, OptionDto{
				Value: opt.Value,
				Label: lbl,
			})
		}
		dto.Options = opts
	default:
		return FieldDto{}, fmt.Errorf("unsupported field kind: %q", f.FieldKind)
	}

	return dto, nil
}

// BuildSignField converts a DocumentField + signer submission into a strict /v1/pades/sign-direct FieldDto.
func BuildSignField(f db.DocumentField, sub FieldSubmission) (FieldDto, error) {
	var cfg FieldConfig
	if len(f.ConfigJSON) > 0 {
		_ = json.Unmarshal(f.ConfigJSON, &cfg)
	}

	kind := strings.ToUpper(f.FieldKind)
	dto := FieldDto{
		FieldName: f.FieldName,
	}

	switch kind {
	case "CFR_PART_21_SIGNATURE":
		dto.FieldType = "SIGNATURE"
		dto.Value = f.FieldName + "_id"

		imgVal := strings.TrimSpace(sub.ImageBase64)
		if imgVal == "" {
			return FieldDto{}, fmt.Errorf("CFR 21 Part 11 signature field %q requires a signature image", f.FieldName)
		}

		reason := strings.TrimSpace(sub.Reason)
		if reason == "" {
			reason = strings.TrimSpace(cfg.DefaultReason)
		}
		if reason == "" {
			reason = "Reviewed and Approved"
		}
		tz := strings.TrimSpace(cfg.TimezoneLabel)
		if tz == "" {
			tz = "UTC"
		}

		w := f.Width
		if w <= 0 {
			w = 255
		}
		h := f.Height
		if h <= 0 {
			h = 60
		}
		scale := math.Min(w/255.0, h/60.0)
		if scale < 0.45 {
			scale = 0.45
		}

		textOffsetX := math.Round(130.0 * scale)
		offY5 := math.Round(5.0 * scale)
		offY20 := math.Round(20.0 * scale)
		offY32 := math.Round(32.0 * scale)
		cnFontSize := strconv.FormatFloat(math.Max(6, math.Round(12.0*scale*2)/2), 'f', -1, 64)
		metaFontSize := strconv.FormatFloat(math.Max(5, math.Round(9.0*scale*2)/2), 'f', -1, 64)

		removeBg := true
		wrapTrue := true
		maxLine2 := 2

		dto.Appearance = &AppearanceDto{
			Images: []AppearanceImageDto{
				{
					Value:            imgVal,
					Fit:              "contain",
					RemoveBackground: &removeBg,
					Alignment: &AlignmentDto{
						Horizontal: "left",
						Vertical:   "center",
					},
				},
			},
			Texts: []AppearanceTextDto{
				{
					Value: "{{cert:cn}}",
					Alignment: &AlignmentDto{
						Horizontal: "left",
						Vertical:   "top",
						OffsetX:    &textOffsetX,
						OffsetY:    &offY5,
					},
					Style: &StyleDto{
						FontProfile: "notoSansBold",
						FontSize:    cnFontSize,
					},
				},
				{
					Value: fmt.Sprintf("{{date:dd MMM yyyy HH:mm}} %s", tz),
					Alignment: &AlignmentDto{
						Horizontal: "left",
						Vertical:   "top",
						OffsetX:    &textOffsetX,
						OffsetY:    &offY20,
					},
					Style: &StyleDto{
						FontSize: metaFontSize,
					},
				},
				{
					Value: fmt.Sprintf("Reason: %s", reason),
					Alignment: &AlignmentDto{
						Horizontal: "left",
						Vertical:   "top",
						OffsetX:    &textOffsetX,
						OffsetY:    &offY32,
					},
					Style: &StyleDto{
						FontSize: metaFontSize,
					},
					Wrap:    &wrapTrue,
					MaxLine: &maxLine2,
				},
			},
		}

	case "SIGNATURE":
		dto.FieldType = "SIGNATURE"
		dto.Value = f.FieldName + "_id"
		imgVal := strings.TrimSpace(sub.ImageBase64)
		txtVal := strings.TrimSpace(sub.TextValue)
		if imgVal != "" {
			removeBg := true
			dto.Appearance = &AppearanceDto{
				Images: []AppearanceImageDto{
					{
						Value:            imgVal,
						RemoveBackground: &removeBg,
						Alignment: &AlignmentDto{
							Horizontal: "center",
							Vertical:   "center",
						},
					},
				},
			}
		} else {
			if txtVal == "" {
				txtVal = "Digitally signed by {{cert:cn}}\n{{date:dd MMM yyyy HH:mm}} UTC"
			}
			dto.Appearance = &AppearanceDto{
				Texts: []AppearanceTextDto{
					{
						Value: txtVal,
						Alignment: &AlignmentDto{
							Horizontal: "center",
							Vertical:   "center",
						},
						Style: &StyleDto{
							FontProfile: "standard",
							FontSize:    "10",
							Color:       "#1E3A8A",
						},
					},
				},
			}
		}

	case "IMAGE":
		imgVal := strings.TrimSpace(sub.ImageBase64)
		if imgVal == "" {
			if s, ok := sub.Value.(string); ok {
				imgVal = strings.TrimSpace(s)
			}
		}
		if imgVal == "" {
			return FieldDto{}, fmt.Errorf("image field %q requires an image", f.FieldName)
		}
		dto.Value = f.FieldName + "_id"
		var rm *bool
		if cfg.RemoveBackground {
			b := true
			rm = &b
		}
		dto.Appearance = &AppearanceDto{
			Images: []AppearanceImageDto{
				{
					Value:            imgVal,
					RemoveBackground: rm,
				},
			},
		}

	case "TEXT":
		valStr := ""
		if sub.Value != nil {
			valStr = fmt.Sprint(sub.Value)
		}
		if valStr == "" {
			valStr = cfg.Placeholder
		}
		dto.Value = valStr
		if cfg.FontSize != "" || cfg.FontProfile != "" || cfg.Color != "" {
			dto.Appearance = &AppearanceDto{
				Style: &StyleDto{
					FontProfile: cfg.FontProfile,
					FontSize:    cfg.FontSize,
					Color:       cfg.Color,
				},
			}
		}

	case "CHECKBOX":
		checked := false
		switch v := sub.Value.(type) {
		case bool:
			checked = v
		case string:
			checked = strings.EqualFold(v, "true") || v == "1" || strings.EqualFold(v, "yes")
		}
		dto.Value = checked

	case "RADIO", "DROPDOWN":
		valStr := ""
		if sub.Value != nil {
			valStr = fmt.Sprint(sub.Value)
		}
		if valStr == "" && len(cfg.Options) > 0 {
			valStr = cfg.Options[0].Value
		}
		dto.Value = valStr

	default:
		return FieldDto{}, fmt.Errorf("unsupported field kind: %q", f.FieldKind)
	}

	return dto, nil
}

func basePlacement(f db.DocumentField, defW, defH float64) *FieldLocationDto {
	w := f.Width
	if w <= 0 {
		w = defW
	}
	h := f.Height
	if h <= 0 {
		h = defH
	}
	return &FieldLocationDto{
		Width:  w,
		Height: h,
		Anchor: &CoordinateAnchorDto{
			Type: "COORDINATE",
			Page: f.Page,
			X:    f.X,
			Y:    f.Y,
		},
		Alignment: &PlacementAlignmentDto{
			Horizontal: "left",
			Vertical:   "top",
		},
	}
}
