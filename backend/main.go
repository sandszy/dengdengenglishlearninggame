package main

import (
	"log"
	"net/http"
	"os"
	"path/filepath"
)

func main() {
	store := NewLevelStore()
	progressPath := os.Getenv("PROGRESS_FILE")
	if progressPath == "" {
		progressPath = filepath.Join("data", "progress.json")
	}

	saveSlotsPath := os.Getenv("SAVE_SLOTS_FILE")
	if saveSlotsPath == "" {
		saveSlotsPath = filepath.Join("data", "save_slots.json")
	}

	server := NewServer(store, NewProgressStore(progressPath), NewSaveSlotStore(saveSlotsPath))

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	log.Printf("backend listening on :%s", port)
	log.Fatal(http.ListenAndServe(":"+port, server.Routes()))
}
