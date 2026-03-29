package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
)

type ProgressStore struct {
	path string
	mu   sync.Mutex
}

type ProgressData struct {
	Stages map[string]StageProgress `json:"stages"`
}

type StageProgress struct {
	BestScore      int  `json:"bestScore"`
	CompletedWords int  `json:"completedWords"`
	LastScore      int  `json:"lastScore"`
	LastPlayedWord int  `json:"lastPlayedWord"`
	CompletedStage bool `json:"completedStage"`
}

type ProgressUpdate struct {
	StageID        string `json:"stageId"`
	CompletedWords int    `json:"completedWords"`
	LastScore      int    `json:"lastScore"`
	BestScore      int    `json:"bestScore"`
	LastPlayedWord int    `json:"lastPlayedWord"`
	CompletedStage bool   `json:"completedStage"`
}

func NewProgressStore(path string) *ProgressStore {
	return &ProgressStore{path: path}
}

func (s *ProgressStore) Load() (ProgressData, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	return s.loadLocked()
}

func (s *ProgressStore) Save(update ProgressUpdate) (ProgressData, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	progress, err := s.loadLocked()
	if err != nil {
		return ProgressData{}, err
	}

	stage := progress.Stages[update.StageID]
	if update.BestScore > stage.BestScore {
		stage.BestScore = update.BestScore
	}
	if update.CompletedWords > stage.CompletedWords {
		stage.CompletedWords = update.CompletedWords
	}
	stage.LastScore = update.LastScore
	stage.LastPlayedWord = update.LastPlayedWord
	stage.CompletedStage = update.CompletedStage
	progress.Stages[update.StageID] = stage

	if err := s.writeLocked(progress); err != nil {
		return ProgressData{}, err
	}

	return progress, nil
}

func (s *ProgressStore) loadLocked() (ProgressData, error) {
	if err := os.MkdirAll(filepath.Dir(s.path), 0o755); err != nil {
		return ProgressData{}, err
	}

	if _, err := os.Stat(s.path); os.IsNotExist(err) {
		progress := ProgressData{Stages: map[string]StageProgress{}}
		if err := s.writeLocked(progress); err != nil {
			return ProgressData{}, err
		}
		return progress, nil
	}

	content, err := os.ReadFile(s.path)
	if err != nil {
		return ProgressData{}, err
	}

	var progress ProgressData
	if err := json.Unmarshal(content, &progress); err != nil {
		return ProgressData{}, err
	}
	if progress.Stages == nil {
		progress.Stages = map[string]StageProgress{}
	}

	return progress, nil
}

func (s *ProgressStore) writeLocked(progress ProgressData) error {
	content, err := json.MarshalIndent(progress, "", "  ")
	if err != nil {
		return err
	}

	return os.WriteFile(s.path, content, 0o644)
}
