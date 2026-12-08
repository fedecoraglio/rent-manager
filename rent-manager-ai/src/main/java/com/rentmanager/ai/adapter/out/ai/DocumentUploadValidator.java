package com.rentmanager.ai.adapter.out.ai;

import com.rentmanager.ai.domain.document.DocumentException;
import com.rentmanager.ai.domain.document.DocumentFormat;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Locale;
import org.apache.pdfbox.Loader;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

@Component
public final class DocumentUploadValidator {
  public static final int MAX_BYTES = 60 * 1024 * 1024;

  public ValidatedUpload validate(final MultipartFile file) {
    if (file.isEmpty()) {
      throw DocumentException.invalid("The document file is empty.");
    }
    if (file.getSize() > MAX_BYTES) {
      throw new DocumentException(
          HttpStatus.CONTENT_TOO_LARGE, "Documents must not exceed 60 MiB.");
    }
    final String suppliedName = file.getOriginalFilename();
    final String normalizedName = suppliedName == null ? "" : suppliedName.replace('\\', '/');
    final String filename = normalizedName.substring(normalizedName.lastIndexOf('/') + 1);
    if (filename.isBlank()
        || filename.length() > 255
        || filename.codePoints().anyMatch(Character::isISOControl)) {
      throw DocumentException.invalid(
          "Provide a filename of at most 255 characters without control characters.");
    }
    final String lowerName = filename.toLowerCase(Locale.ROOT);
    final DocumentFormat format =
        Arrays.stream(DocumentFormat.values())
            .filter(candidate -> lowerName.endsWith(candidate.extension()))
            .filter(candidate -> candidate.contentType().equalsIgnoreCase(file.getContentType()))
            .findFirst()
            .orElseThrow(
                () ->
                    new DocumentException(
                        HttpStatus.UNSUPPORTED_MEDIA_TYPE,
                        "Upload a PDF or DOCX with a matching filename extension and media type."));
    try (final var input = file.getInputStream()) {
      final byte[] content = input.readNBytes(MAX_BYTES + 1);
      if (content.length > MAX_BYTES) {
        throw new DocumentException(
            HttpStatus.CONTENT_TOO_LARGE, "Documents must not exceed 60 MiB.");
      }
      if (format == DocumentFormat.DOCX) {
        return new ValidatedUpload(filename, format, content);
      }
      if (content.length < 5
          || !new String(content, 0, 5, StandardCharsets.US_ASCII).equals("%PDF-")) {
        throw DocumentException.invalid("The uploaded file is not a valid PDF.");
      }
      try (final var pdf = Loader.loadPDF(content)) {
        if (pdf.isEncrypted() || pdf.getNumberOfPages() == 0) {
          throw DocumentException.invalid(
              "The PDF must have at least one page and must not be encrypted.");
        }
      }
      return new ValidatedUpload(filename, format, content);
    } catch (final IOException exception) {
      throw new DocumentException(
          HttpStatus.BAD_REQUEST,
          "The PDF could not be read; upload a valid, unencrypted PDF.",
          exception);
    }
  }

  public record ValidatedUpload(String filename, DocumentFormat format, byte[] content) {}
}
