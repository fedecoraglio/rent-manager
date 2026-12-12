package domain

type PropertySummary struct {
	PropertyID            int64
	PropertyTitle         string
	TenantName            string
	Currency              string
	RentalContractSummary *RentalContractSummary
}
