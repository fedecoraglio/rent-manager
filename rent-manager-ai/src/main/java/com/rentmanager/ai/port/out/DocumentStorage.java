package com.rentmanager.ai.port.out;

import com.rentmanager.ai.domain.document.DocumentFormat;
import com.rentmanager.ai.domain.document.DocumentScope;
import java.util.UUID;

public interface DocumentStorage {
  String save(DocumentScope scope, UUID id, DocumentFormat format, byte[] content);

  byte[] read(String path);

  void remove(String path);

  boolean stageDeletion(String path);

  void restoreDeletion(String path);

  void completeDeletion(String path);
}
