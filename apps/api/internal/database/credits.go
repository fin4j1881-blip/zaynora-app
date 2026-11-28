package database

import "database/sql"

func LogCredit(db *sql.DB, username string, amount int, reason string) {
	_, _ = db.Exec("INSERT INTO credit_logs (username, amount, reason) VALUES (?, ?, ?)", username, amount, reason)
}
