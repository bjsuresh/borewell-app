-- Plain tables to read from psql, the Neon console or a reporting tool.
-- The app itself does not use them.
CREATE VIEW v_customers AS
SELECT company_id, id, data->>'name' AS name, data->>'kind' AS kind, data->>'phone' AS phone,
       data->>'place' AS place, NULLIF(data->>'openingBalance', '')::numeric AS opening_balance, updated_at
FROM records WHERE collection = 'parties' AND NOT deleted;

CREATE VIEW v_jobs AS
SELECT company_id, id, data->>'jobNo' AS job_no, data->>'stage' AS stage, data->>'serviceType' AS service_type,
       data->>'priority' AS priority, data->>'place' AS place, data->>'customerId' AS customer_id,
       data->>'technicianId' AS technician_id, NULLIF(data->>'scheduledDate', '')::date AS scheduled_date,
       NULLIF(data->>'completedOn', '')::date AS completed_on, NULLIF(data->>'estimate', '')::numeric AS estimate, updated_at
FROM records WHERE collection = 'jobs' AND NOT deleted;

CREATE VIEW v_bills AS
SELECT company_id, id, data->>'billNo' AS bill_no, NULLIF(data->>'date', '')::date AS bill_date, data->>'place' AS place,
       data->>'customerId' AS customer_id, data->>'agentId' AS agent_id, data->>'vehicleId' AS vehicle_id,
       NULLIF(data->>'depthFt', '')::numeric AS depth_ft, NULLIF(data->>'drillingAmount', '')::numeric AS drilling_amount,
       NULLIF(data->>'total', '')::numeric AS total, updated_at
FROM records WHERE collection = 'bills' AND NOT deleted;

CREATE VIEW v_invoices AS
SELECT company_id, id, data->>'invoiceNo' AS invoice_no, NULLIF(data->>'date', '')::date AS invoice_date,
       NULLIF(data->>'dueDate', '')::date AS due_date, data->>'customerId' AS customer_id, data->>'jobId' AS job_id,
       NULLIF(data->>'taxable', '')::numeric AS taxable, NULLIF(data->>'cgst', '')::numeric AS cgst, NULLIF(data->>'sgst', '')::numeric AS sgst,
       NULLIF(data->>'igst', '')::numeric AS igst, NULLIF(data->>'total', '')::numeric AS total, updated_at
FROM records WHERE collection = 'invoices' AND NOT deleted;

CREATE VIEW v_transactions AS
SELECT company_id, id, NULLIF(data->>'date', '')::date AS txn_date, data->>'kind' AS kind,
       NULLIF(data->>'amount', '')::numeric AS amount, data->>'category' AS category, data->>'accountId' AS account_id,
       data->>'partyId' AS party_id, data->>'refType' AS ref_type, data->>'refId' AS ref_id, updated_at
FROM records WHERE collection = 'transactions' AND NOT deleted;
