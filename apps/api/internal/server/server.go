package server

import (
	"database/sql"
	"fmt"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"wave/internal/database"
	"wave/internal/httpx"
)

var (
	db    *sql.DB
	hub   *Hub
	botGW *BotGateway
)

// Run initializes the application and serves HTTP requests.
func Run() {
	_ = os.MkdirAll(uploadsRootDir, 0755)
	_ = os.MkdirAll(webRootDir, 0755)

	dsn := strings.TrimSpace(os.Getenv("ZAYNORA_DSN"))
	if dsn == "" {
		dsn = "root:rootpassword@tcp(127.0.0.1:3306)/dinle_platform?parseTime=true&charset=utf8mb4"
	}
	if err := database.EnsureExists(dsn); err != nil {
		log.Printf("Veritabanı ön kontrol uyarısı: %v", err)
	}
	var err error
	db, err = database.Open(dsn)
	if err != nil {
		log.Fatal("Veritabanı açılamadı:", err)
	}
	defer db.Close()
	if err := db.Ping(); err != nil {
		log.Fatal("MySQL bağlantı hatası:", err)
	}

	hub = NewHub(db)
	database.Migrate(db)
	botGW = NewBotGateway(db, hub)
	go StartTurnServer()
	StartStatusMonitor()
	StartChestExpiryWorker()

	listenAddr := strings.TrimSpace(os.Getenv("ZAYNORA_PORT"))
	if listenAddr == "" {
		listenAddr = ":8090"
	} else if !strings.Contains(listenAddr, ":") {
		listenAddr = ":" + listenAddr
	}
	fmt.Printf("ZAYNORA Platformu hazır (Port %s)\n", listenAddr)
	srv := &http.Server{
		Addr:              listenAddr,
		Handler:           httpx.Gzip(newMux()),
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	log.Fatal(srv.ListenAndServe())
}
