package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"time"
)

const maxSaveSlots = 10

type SaveSlot struct {
	ID                  string `json:"id"`
	LevelID             string `json:"levelId"`
	LevelLabel          string `json:"levelLabel"`
	ProgressLabel       string `json:"progressLabel"`
	SavedAtLabel        string `json:"savedAtLabel"`
	CurrentWordIndex    int    `json:"currentWordIndex"`
	ActiveSentenceIndex int    `json:"activeSentenceIndex"`
	CurrentStationIndex int    `json:"currentStationIndex"`
	StageScore          int    `json:"stageScore"`
	Lives               int    `json:"lives"`
	SelectedCar         string `json:"selectedCar"`
	SavedAtUnix         int64  `json:"savedAtUnix"`
}

type SaveSlotPayload struct {
	LevelID             string `json:"levelId"`
	LevelLabel          string `json:"levelLabel"`
	ProgressLabel       string `json:"progressLabel"`
	SavedAtLabel        string `json:"savedAtLabel"`
	CurrentWordIndex    int    `json:"currentWordIndex"`
	ActiveSentenceIndex int    `json:"activeSentenceIndex"`
	CurrentStationIndex int    `json:"currentStationIndex"`
	StageScore          int    `json:"stageScore"`
	Lives               int    `json:"lives"`
	SelectedCar         string `json:"selectedCar"`
}

type SaveSlotStore struct {
	path string
	mu   sync.Mutex
}

func NewSaveSlotStore(path string) *SaveSlotStore {
	return &SaveSlotStore{path: path}
}

func (s *SaveSlotStore) List() ([]SaveSlot, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	return s.loadLocked()
}

func (s *SaveSlotStore) Save(payload SaveSlotPayload) ([]SaveSlot, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	slots, err := s.loadLocked()
	if err != nil {
		return nil, err
	}

	now := time.Now()
	slot := SaveSlot{
		ID:                  fmt.Sprintf("%d-%d", now.UnixNano(), len(slots)+1),
		LevelID:             payload.LevelID,
		LevelLabel:          payload.LevelLabel,
		ProgressLabel:       payload.ProgressLabel,
		SavedAtLabel:        payload.SavedAtLabel,
		CurrentWordIndex:    payload.CurrentWordIndex,
		ActiveSentenceIndex: payload.ActiveSentenceIndex,
		CurrentStationIndex: payload.CurrentStationIndex,
		StageScore:          payload.StageScore,
		Lives:               payload.Lives,
		SelectedCar:         payload.SelectedCar,
		SavedAtUnix:         now.Unix(),
	}

	next := append([]SaveSlot{slot}, slots...)
	if len(next) > maxSaveSlots {
		next = next[:maxSaveSlots]
	}

	if err := s.writeLocked(next); err != nil {
		return nil, err
	}

	return next, nil
}

func (s *SaveSlotStore) Delete(slotID string) ([]SaveSlot, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	slots, err := s.loadLocked()
	if err != nil {
		return nil, err
	}

	next := make([]SaveSlot, 0, len(slots))
	for _, slot := range slots {
		if slot.ID != slotID {
			next = append(next, slot)
		}
	}

	if err := s.writeLocked(next); err != nil {
		return nil, err
	}

	return next, nil
}

func (s *SaveSlotStore) loadLocked() ([]SaveSlot, error) {
	if err := os.MkdirAll(filepath.Dir(s.path), 0o755); err != nil {
		return nil, err
	}

	if _, err := os.Stat(s.path); os.IsNotExist(err) {
		if err := s.writeLocked([]SaveSlot{}); err != nil {
			return nil, err
		}
		return []SaveSlot{}, nil
	}

	content, err := os.ReadFile(s.path)
	if err != nil {
		return nil, err
	}

	var slots []SaveSlot
	if len(content) == 0 {
		return []SaveSlot{}, nil
	}
	if err := json.Unmarshal(content, &slots); err != nil {
		return nil, err
	}

	if slots == nil {
		return []SaveSlot{}, nil
	}

	if len(slots) > maxSaveSlots {
		slots = slots[:maxSaveSlots]
	}

	return slots, nil
}

func (s *SaveSlotStore) writeLocked(slots []SaveSlot) error {
	content, err := json.MarshalIndent(slots, "", "  ")
	if err != nil {
		return err
	}

	return os.WriteFile(s.path, content, 0o644)
}
