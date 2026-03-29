package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
)

func newTestServer(t *testing.T) *Server {
	t.Helper()
	progressPath := filepath.Join(t.TempDir(), "progress.json")
	saveSlotsPath := filepath.Join(t.TempDir(), "save_slots.json")
	return NewServer(NewLevelStore(), NewProgressStore(progressPath), NewSaveSlotStore(saveSlotsPath))
}

func TestHandleLevels(t *testing.T) {
	server := newTestServer(t)

	req := httptest.NewRequest(http.MethodGet, "/api/levels", nil)
	rec := httptest.NewRecorder()

	server.Routes().ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", rec.Code)
	}

	var summaries []LevelSummary
	if err := json.Unmarshal(rec.Body.Bytes(), &summaries); err != nil {
		t.Fatalf("failed to decode response: %v", err)
	}

	if len(summaries) != 3 {
		t.Fatalf("expected 3 levels, got %d", len(summaries))
	}

	if summaries[0].WordCount < 10 {
		t.Fatalf("expected a fuller word bank, got word count %d", summaries[0].WordCount)
	}
}

func TestHandleLevelByID(t *testing.T) {
	server := newTestServer(t)

	req := httptest.NewRequest(http.MethodGet, "/api/levels/movers", nil)
	rec := httptest.NewRecorder()

	server.Routes().ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", rec.Code)
	}

	var level Level
	if err := json.Unmarshal(rec.Body.Bytes(), &level); err != nil {
		t.Fatalf("failed to decode response: %v", err)
	}

	if level.ID != "movers" {
		t.Fatalf("expected movers, got %s", level.ID)
	}

	if len(level.Words) < 10 {
		t.Fatalf("expected 10+ words in stage, got %d", len(level.Words))
	}
}

func TestCheckAnswerCorrect(t *testing.T) {
	server := newTestServer(t)

	body, err := json.Marshal(AnswerRequest{WordID: "starters-book", Letters: []string{"b", "o", "o", "k"}})
	if err != nil {
		t.Fatalf("failed to marshal body: %v", err)
	}

	req := httptest.NewRequest(http.MethodPost, "/api/levels/starters/check", bytes.NewReader(body))
	rec := httptest.NewRecorder()

	server.Routes().ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", rec.Code)
	}

	var response AnswerResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &response); err != nil {
		t.Fatalf("failed to decode response: %v", err)
	}

	if !response.Correct {
		t.Fatal("expected answer to be correct")
	}
}

func TestHandleProgress(t *testing.T) {
	server := newTestServer(t)

	update, err := json.Marshal(ProgressUpdate{
		StageID:        "starters",
		CompletedWords: 3,
		LastScore:      120,
		BestScore:      120,
		LastPlayedWord: 3,
		CompletedStage: false,
	})
	if err != nil {
		t.Fatalf("failed to marshal update: %v", err)
	}

	req := httptest.NewRequest(http.MethodPost, "/api/progress", bytes.NewReader(update))
	rec := httptest.NewRecorder()

	server.Routes().ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", rec.Code)
	}

	req = httptest.NewRequest(http.MethodGet, "/api/progress", nil)
	rec = httptest.NewRecorder()
	server.Routes().ServeHTTP(rec, req)

	var progress ProgressData
	if err := json.Unmarshal(rec.Body.Bytes(), &progress); err != nil {
		t.Fatalf("failed to decode progress: %v", err)
	}

	if progress.Stages["starters"].BestScore != 120 {
		t.Fatalf("expected best score 120, got %d", progress.Stages["starters"].BestScore)
	}
}

func TestHandleSaveSlots(t *testing.T) {
	server := newTestServer(t)

	createBody, err := json.Marshal(SaveSlotPayload{
		LevelID:             "starters",
		LevelLabel:          "Starters: Cambridge YLE Starters",
		ProgressLabel:       "1/20",
		SavedAtLabel:        "Auto · test",
		CurrentWordIndex:    1,
		ActiveSentenceIndex: 0,
		CurrentStationIndex: 2,
		StageScore:          30,
		Lives:               3,
		SelectedCar:         "lincoln-nautilus",
	})
	if err != nil {
		t.Fatalf("failed to marshal save slot payload: %v", err)
	}

	req := httptest.NewRequest(http.MethodPost, "/api/save-slots", bytes.NewReader(createBody))
	rec := httptest.NewRecorder()
	server.Routes().ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", rec.Code)
	}

	var created []SaveSlot
	if err := json.Unmarshal(rec.Body.Bytes(), &created); err != nil {
		t.Fatalf("failed to decode save slots: %v", err)
	}
	if len(created) != 1 {
		t.Fatalf("expected 1 save slot, got %d", len(created))
	}

	req = httptest.NewRequest(http.MethodGet, "/api/save-slots", nil)
	rec = httptest.NewRecorder()
	server.Routes().ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", rec.Code)
	}

	var listed []SaveSlot
	if err := json.Unmarshal(rec.Body.Bytes(), &listed); err != nil {
		t.Fatalf("failed to decode listed save slots: %v", err)
	}
	if len(listed) != 1 {
		t.Fatalf("expected 1 save slot, got %d", len(listed))
	}

	req = httptest.NewRequest(http.MethodDelete, "/api/save-slots/"+created[0].ID, nil)
	rec = httptest.NewRecorder()
	server.Routes().ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", rec.Code)
	}

	var afterDelete []SaveSlot
	if err := json.Unmarshal(rec.Body.Bytes(), &afterDelete); err != nil {
		t.Fatalf("failed to decode save slots after delete: %v", err)
	}
	if len(afterDelete) != 0 {
		t.Fatalf("expected 0 save slots after delete, got %d", len(afterDelete))
	}
}
