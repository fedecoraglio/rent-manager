package domain

import (
	"io"
	"time"
)

const (
	MaxDocumentBytes int64 = 60 * 1024 * 1024
	DocumentMimePDF        = "application/pdf"
	DocumentMimeDOCX       = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
)

type DocumentScope struct{ PropertyID, ContractID int64 }

type ContractQuestion struct{ Question string }
type Document struct {
	ID, Type, Filename, ContentType string
	Size                            int64
	CreatedAt                       time.Time
}
type DocumentUpload struct {
	Filename, ContentType, Type string
	Size                        int64
	Content                     io.Reader
}
type DocumentDownload struct {
	Content            []byte
	ContentDisposition string
	ContentType        string
}

const (
	ErrCodeAIUnavailable         ErrorCode = "AI_0001"
	ErrCodeAITimeout             ErrorCode = "AI_0002"
	ErrCodeDocumentTooLarge      ErrorCode = "AI_0003"
	ErrCodeDocumentUnsupported   ErrorCode = "AI_0004"
	ErrCodeDocumentUnprocessable ErrorCode = "AI_0005"
)
