package main

type LevelStore struct {
	levels []Level
}

type Level struct {
	ID          string     `json:"id"`
	Difficulty  string     `json:"difficulty"`
	Title       string     `json:"title"`
	Description string     `json:"description"`
	WordCount   int        `json:"wordCount"`
	Words       []Word     `json:"words"`
	Sentences   []Sentence `json:"sentences"`
}

type Sentence struct {
	ID       string            `json:"id"`
	Text     string            `json:"text"`
	WordIDs  []string          `json:"wordIds"`
	Stations []SentenceStation `json:"stations"`
}

type SentenceStation struct {
	Kind   string `json:"kind"`
	Text   string `json:"text"`
	WordID string `json:"wordId,omitempty"`
}

type Word struct {
	ID               string   `json:"id"`
	TargetWord       string   `json:"targetWord"`
	Letters          []string `json:"letters"`
	WrongLetters     []string `json:"wrongLetters"`
	RootFamily       string   `json:"rootFamily"`
	RootHint         string   `json:"rootHint"`
	RelatedWords     []string `json:"relatedWords"`
	Prompt           string   `json:"prompt"`
	Hint             string   `json:"hint"`
	BusStops         []string `json:"busStops"`
	IllustrationHint string   `json:"illustrationHint"`
	Emoji            string   `json:"emoji"`
	Theme            string   `json:"theme"`
	RewardBadge      string   `json:"rewardBadge"`
	SourcePos        string   `json:"sourcePos,omitempty"`
	SentenceIndex    int      `json:"sentenceIndex"`
	SentencePosition int      `json:"sentencePosition"`
	SentenceText     string   `json:"sentenceText"`
}

func NewLevelStore() *LevelStore {
	levels := loadWordBankLevels()
	return &LevelStore{levels: levels}
}

func (s *LevelStore) ListLevels() []Level {
	return s.levels
}

func (s *LevelStore) FindLevel(id string) (Level, bool) {
	for _, level := range s.levels {
		if level.ID == id {
			return level, true
		}
	}

	return Level{}, false
}

func (s *LevelStore) FindWord(levelID string, wordID string) (Word, bool) {
	level, ok := s.FindLevel(levelID)
	if !ok {
		return Word{}, false
	}

	for _, word := range level.Words {
		if word.ID == wordID {
			return word, true
		}
	}

	return Word{}, false
}
