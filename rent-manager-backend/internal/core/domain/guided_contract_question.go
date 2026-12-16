package domain

type GuidedContractQuestion struct {
	ID string `json:"id"`
}

func GuidedContractQuestions() []GuidedContractQuestion {
	return []GuidedContractQuestion{{"expiration"}, {"late_payment"}, {"handover"}}
}

type GuidedContractSource struct {
	Field    string `json:"field"`
	Filename string `json:"filename,omitempty"`
	Clause   string `json:"clause,omitempty"`
	Page     *int   `json:"page,omitempty"`
	Quote    string `json:"quote"`
}

type GuidedContractAnswer struct {
	SchemaVersion int                    `json:"schemaVersion"`
	QuestionID    string                 `json:"questionId"`
	Status        string                 `json:"status"`
	Details       map[string]string      `json:"details"`
	Sources       []GuidedContractSource `json:"sources"`
}
