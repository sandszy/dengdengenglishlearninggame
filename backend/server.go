package main

import (
	"encoding/json"
	"net/http"
	"strings"
)

type Server struct {
	store         *LevelStore
	progressStore *ProgressStore
	saveSlotStore *SaveSlotStore
}

type LevelSummary struct {
	ID             string `json:"id"`
	Difficulty     string `json:"difficulty"`
	Title          string `json:"title"`
	Description    string `json:"description"`
	WordCount      int    `json:"wordCount"`
	CompletedWords int    `json:"completedWords,omitempty"`
	BestScore      int    `json:"bestScore,omitempty"`
}

type AnswerRequest struct {
	WordID  string   `json:"wordId"`
	Letters []string `json:"letters"`
}

type AnswerResponse struct {
	Correct         bool     `json:"correct"`
	Expected        []string `json:"expected"`
	Submitted       []string `json:"submitted"`
	ProgressPercent int      `json:"progressPercent"`
	Message         string   `json:"message"`
}

func NewServer(store *LevelStore, progressStore *ProgressStore, saveSlotStore *SaveSlotStore) *Server {
	return &Server{store: store, progressStore: progressStore, saveSlotStore: saveSlotStore}
}

func (s *Server) Routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/api/levels", s.handleLevels)
	mux.HandleFunc("/api/levels/", s.handleLevelByID)
	mux.HandleFunc("/api/progress", s.handleProgress)
	mux.HandleFunc("/api/save-slots", s.handleSaveSlots)
	mux.HandleFunc("/api/save-slots/", s.handleSaveSlotByID)
	return withCORS(mux)
}

func (s *Server) handleLevels(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	progress, err := s.progressStore.Load()
	if err != nil {
		http.Error(w, "failed to load progress", http.StatusInternalServerError)
		return
	}

	levels := s.store.ListLevels()
	summaries := make([]LevelSummary, 0, len(levels))
	for _, level := range levels {
		stageProgress := progress.Stages[level.ID]
		summaries = append(summaries, LevelSummary{
			ID:             level.ID,
			Difficulty:     level.Difficulty,
			Title:          level.Title,
			Description:    level.Description,
			WordCount:      level.WordCount,
			CompletedWords: stageProgress.CompletedWords,
			BestScore:      stageProgress.BestScore,
		})
	}

	writeJSON(w, summaries)
}

func (s *Server) handleLevelByID(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(r.URL.Path, "/api/levels/")
	parts := strings.Split(path, "/")
	if len(parts) == 0 || parts[0] == "" {
		http.NotFound(w, r)
		return
	}

	levelID := parts[0]
	level, ok := s.store.FindLevel(levelID)
	if !ok {
		http.NotFound(w, r)
		return
	}

	if len(parts) == 1 {
		if r.Method != http.MethodGet {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		writeJSON(w, level)
		return
	}

	if len(parts) == 2 && parts[1] == "check" {
		if r.Method != http.MethodPost {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		s.handleCheckAnswer(w, r, level)
		return
	}

	http.NotFound(w, r)
}

func (s *Server) handleCheckAnswer(w http.ResponseWriter, r *http.Request, level Level) {
	var req AnswerRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "invalid json body", http.StatusBadRequest)
		return
	}

	word, ok := s.store.FindWord(level.ID, req.WordID)
	if !ok {
		http.Error(w, "word not found", http.StatusNotFound)
		return
	}

	correct := sameTokens(word.Letters, req.Letters)
	progressPercent := matchedPrefixPercent(word.Letters, req.Letters)
	message := "The bus took a wrong turn. Try another letter path."
	if correct {
		message = "Great job! The bus reached the next station."
	}

	writeJSON(w, AnswerResponse{
		Correct:         correct,
		Expected:        word.Letters,
		Submitted:       req.Letters,
		ProgressPercent: progressPercent,
		Message:         message,
	})
}

func (s *Server) handleProgress(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		progress, err := s.progressStore.Load()
		if err != nil {
			http.Error(w, "failed to load progress", http.StatusInternalServerError)
			return
		}
		writeJSON(w, progress)
	case http.MethodPost:
		var update ProgressUpdate
		if err := json.NewDecoder(r.Body).Decode(&update); err != nil {
			http.Error(w, "invalid json body", http.StatusBadRequest)
			return
		}

		progress, err := s.progressStore.Save(update)
		if err != nil {
			http.Error(w, "failed to save progress", http.StatusInternalServerError)
			return
		}
		writeJSON(w, progress)
	default:
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
	}
}

func (s *Server) handleSaveSlots(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		slots, err := s.saveSlotStore.List()
		if err != nil {
			http.Error(w, "failed to load save slots", http.StatusInternalServerError)
			return
		}
		writeJSON(w, slots)
	case http.MethodPost:
		var payload SaveSlotPayload
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			http.Error(w, "invalid json body", http.StatusBadRequest)
			return
		}
		slots, err := s.saveSlotStore.Save(payload)
		if err != nil {
			http.Error(w, "failed to save slot", http.StatusInternalServerError)
			return
		}
		writeJSON(w, slots)
	default:
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
	}
}

func (s *Server) handleSaveSlotByID(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodDelete {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	slotID := strings.TrimPrefix(r.URL.Path, "/api/save-slots/")
	if slotID == "" {
		http.NotFound(w, r)
		return
	}

	slots, err := s.saveSlotStore.Delete(slotID)
	if err != nil {
		http.Error(w, "failed to delete slot", http.StatusInternalServerError)
		return
	}
	writeJSON(w, slots)
}

func sameTokens(expected []string, submitted []string) bool {
	if len(expected) != len(submitted) {
		return false
	}

	for i := range expected {
		if expected[i] != submitted[i] {
			return false
		}
	}

	return true
}

func matchedPrefixPercent(expected []string, submitted []string) int {
	if len(expected) == 0 {
		return 0
	}

	matched := 0
	limit := len(submitted)
	if len(expected) < limit {
		limit = len(expected)
	}

	for i := 0; i < limit; i++ {
		if expected[i] != submitted[i] {
			break
		}
		matched++
	}

	return matched * 100 / len(expected)
}

func writeJSON(w http.ResponseWriter, value any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(value)
}

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")

		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}

		next.ServeHTTP(w, r)
	})
}
