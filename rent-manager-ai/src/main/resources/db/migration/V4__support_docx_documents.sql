ALTER TABLE documents
    ALTER COLUMN stored_filename TYPE VARCHAR(41),
    DROP CONSTRAINT documents_content_type_check,
    ADD CONSTRAINT documents_content_type_check CHECK (content_type IN
        ('application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'));
