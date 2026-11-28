-- Runs once when the Docker volume is first created.
-- A separate database for API integration tests, so tests never touch dev data.
CREATE DATABASE habit_tracker_test OWNER habit;
