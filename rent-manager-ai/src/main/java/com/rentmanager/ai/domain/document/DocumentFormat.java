package com.rentmanager.ai.domain.document;

public enum DocumentFormat {
  PDF(".pdf", "application/pdf"),
  DOCX(".docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");

  private final String extension;
  private final String contentType;

  DocumentFormat(final String extension, final String contentType) {
    this.extension = extension;
    this.contentType = contentType;
  }

  public String extension() {
    return extension;
  }

  public String contentType() {
    return contentType;
  }
}
