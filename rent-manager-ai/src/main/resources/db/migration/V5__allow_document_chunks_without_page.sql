-- DOCX sections have no stable page number. Keep shared scope metadata mandatory.
-- PDF chunks continue to provide page numbers for source citations.
ALTER TABLE vector_store
    DROP CONSTRAINT vector_store_metadata_check,
    ADD CONSTRAINT vector_store_metadata_check CHECK (
        metadata ?& ARRAY['documentId', 'propertyId', 'contractId', 'documentType', 'filename']
    );
