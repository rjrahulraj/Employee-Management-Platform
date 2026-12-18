-- Creates the test database alongside the development database.
-- Runs once on first container startup.
SELECT 'CREATE DATABASE emp_dev_test'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'emp_dev_test')\gexec
