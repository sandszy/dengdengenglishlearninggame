#!/usr/bin/env ruby
# frozen_string_literal: true

require "json"

ROOT = File.expand_path("..", __dir__)
WORD_BANK_PATH = File.join(ROOT, "word_bank.json")
SENTENCE_BANK_PATH = File.join(ROOT, "sentence_bank.json")

NAME_WORDS = %w[alex alice ann ben betty bill charlie clare daisy emma grace jill kim lucy may nick pat sam sue tom vicky william zoe].freeze
UNCOUNTABLE_NOUNS = %w[advice bread cheese chocolate coffee flour food fruit furniture homework icecream information juice lemonade meat milk music paper pasta pepper rice salad soup sugar tea toothpaste water weather wifi].freeze

THEME_BUCKETS = {
  people: %w[aunt baby brother child children cousin dad daughter family father friend friends girl grandma grandfather granny grandpa man men mother mummy mum nurse people person sister son teacher uncle waiter wife woman women boy boys classmate doctor farmer parent parents pupil pupils],
  animals: %w[animal ant bear bee beetle bird butterfly camel cat chicken chimpanzee cow crocodile dinosaur dog dolphin donkey duck elephant fish frog giraffe goat hippo horse kangaroo kitten lizard monkey mouse mice panda parrot penguin rabbit sheep shark snake spider tiger tortoise whale zebra zoo],
  food: %w[apple banana bean beans bread breakfast burger butter cake candy carrot cheese chicken chips chocolate coconut coffee cookie cookies cereal dinner drink egg eggs fish flour food fries fruit grape grapes honey icecream juice lemonade lemon lime lunch mango meat milk onion orange pasta pear pepper pineapple pizza potato potatoes rice salad sandwich sausage soup sugar tea tomato watermelon yoghurt],
  school: %w[alphabet answer app board book books bookcase bookshop classroom class college comic computer corner dictionary eraser example homework lesson letter line marker page paper pen pencil picture question radio ruler school sentence story text word words website wifi teacher],
  home: %w[apartment armchair balcony basement bath bathroom bedroom blanket bottle bowl box brush bucket carpet cave chair clock cooker cupboard desk door downstairs drawer floor flat fridge garden glass home house key kitchen lamp lift livingroom mat mirror pillow room shelf shower soap sofa stairs table towel toothbrush toothpaste upstairs wall wardrobe window],
  clothes: %w[bag boot boots cap clothes coat costume dress glove gloves handbag hat jacket jeans shirt shoe shoes shorts skirt sock socks sweater swimsuit tie trainer trainers trouser trousers tshirt umbrella watch wear],
  body: %w[arm back beard body ear eye face feet finger foot hair hand head leg mouth neck nose shoulder tooth teeth],
  colours: %w[black blue brown colour colours green grey orange pink purple red white yellow],
  games: %w[badminton baseball basketball bat ball balloon bike bicycle boardgame camera doll football game guitar hockey kite motorbike piano playground scooter skateboard tennis toy toys video violin],
  places: %w[airport beach bridge castle cinema city classroom clinic country countryside farm forest hill hospital market mountain park playground river road room school shop shoppingcentre street supermarket town village zoo],
  travel: %w[bike bicycle boat bus car helicopter lorry motorbike plane ship taxi train truck van],
  weather: %w[afternoon cloud clouds cold hot rain rainy sky snow sunny weather wind windy],
  nature: %w[beach flower flowers forest garden grass jungle lake leaf leaves moon mountain plant plants river rock sea star sun tree trees waterfall world],
  time: %w[afternoon birthday calendar day days evening friday morning monday month months night saturday sunday thursday time today tomorrow tuesday wednesday weekend year years],
  tech: %w[app camera computer keyboard laptop phone radio screen television tv video website wifi]
}.freeze

POS_ORDER = {
  "title" => 0,
  "pron" => 1,
  "det" => 2,
  "conj" => 3,
  "prep" => 4,
  "dis" => 5,
  "int" => 6,
  "adv" => 7,
  "adj" => 8,
  "v" => 9,
  "n" => 10
}.freeze

THEME_ORDER = %w[people animals food school home clothes body colours games places travel weather nature time tech generic].freeze.each_with_index.to_h.freeze

def tags_for(word)
  word.fetch("sourcePos", "").split("+").map(&:strip)
end

def has_tag?(word, tag)
  tags_for(word).include?(tag)
end

def target_word(word)
  word.fetch("targetWord")
end

def normalized_word(word)
  target_word(word).downcase
end

def title_word(text)
  return text if text.empty?

  text[0].upcase + text[1..]
end

def helper_station(text)
  { "kind" => "helper", "text" => text }
end

def word_station(word, text = nil)
  { "kind" => "word", "text" => (text || target_word(word)), "wordId" => word.fetch("id") }
end

def primary_pos(word)
  tags = tags_for(word)
  POS_ORDER.keys.find { |tag| tags.include?(tag) } || "n"
end

def semantic_bucket(word)
  lowered = normalized_word(word)
  return "people" if NAME_WORDS.include?(lowered)

  THEME_BUCKETS.each do |bucket, items|
    return bucket.to_s if items.include?(lowered)
  end

  case primary_pos(word)
  when "adj"
    "colours"
  when "v"
    "games"
  when "n"
    "generic"
  else
    primary_pos(word)
  end
end

def planning_key(word)
  [
    THEME_ORDER.fetch(semantic_bucket(word), THEME_ORDER.length),
    POS_ORDER.fetch(primary_pos(word), 99),
    normalized_word(word)
  ]
end

def take_word(words, excluded_ids = [], &predicate)
  excluded = excluded_ids.to_h { |id| [id, true] }
  words.find { |word| !excluded[word["id"]] && predicate.call(word) }
end

def take_related_word(words, anchor, excluded_ids = [], &predicate)
  excluded = excluded_ids.to_h { |id| [id, true] }
  anchor_bucket = semantic_bucket(anchor)
  words.find do |word|
    next false if excluded[word["id"]]
    next false unless predicate.call(word)

    semantic_bucket(word) == anchor_bucket
  end || take_word(words, excluded_ids, &predicate)
end

def take_same_bucket_word(words, anchor, excluded_ids = [], &predicate)
  excluded = excluded_ids.to_h { |id| [id, true] }
  anchor_bucket = semantic_bucket(anchor)
  words.find do |word|
    next false if excluded[word["id"]]
    next false unless predicate.call(word)

    semantic_bucket(word) == anchor_bucket
  end
end

def remove_words(words, selected_words)
  used = Hash.new(0)
  selected_words.each { |word| used[word["id"]] += 1 }
  words.reject do |word|
    next false unless used[word["id"]].positive?

    used[word["id"]] -= 1
    true
  end
end

def name_word?(word)
  NAME_WORDS.include?(normalized_word(word))
end

def pronoun_word?(word)
  has_tag?(word, "pron")
end

def verb_word?(word)
  has_tag?(word, "v")
end

def noun_word?(word)
  has_tag?(word, "n") || name_word?(word)
end

def adjective_word?(word)
  has_tag?(word, "adj")
end

def preposition_word?(word)
  has_tag?(word, "prep")
end

def adverb_word?(word)
  has_tag?(word, "adv")
end

def determiner_word?(word)
  has_tag?(word, "det")
end

def connector_word?(word)
  has_tag?(word, "conj") || has_tag?(word, "dis")
end

def question_word?(word)
  has_tag?(word, "int")
end

def subject_word?(word)
  name_word?(word) || pronoun_word?(word) || (noun_word?(word) && !abstract_noun_word?(word))
end

def object_noun_word?(word)
  noun_word?(word) && !name_word?(word)
end

def scene_object_word?(word)
  return false unless object_noun_word?(word)

  !%w[people time generic].include?(semantic_bucket(word))
end

def useful_preposition_word?(word)
  return false unless preposition_word?(word)

  %w[in on under behind between by near next at with from to into across].include?(normalized_word(word))
end

def abstract_noun_word?(word)
  %w[afternoon again alphabet answer home homework information music question story time weather word words].include?(normalized_word(word))
end

def plural_like?(text)
  text.end_with?("s") && !text.end_with?("ss")
end

def article_for(text)
  return "a" if text.empty?

  %w[a e i o u].include?(text[0].downcase) ? "an" : "a"
end

def noun_phrase(word, article = nil)
  text = normalized_word(word)
  if article
    return [text, [word_station(word)]] if name_word?(word)

    return ["#{article} #{text}", [helper_station(article), word_station(word)]]
  end

  return [text, [word_station(word)]] if plural_like?(text) || name_word?(word) || UNCOUNTABLE_NOUNS.include?(text)

  chosen_article = article || article_for(text)
  ["#{chosen_article} #{text}", [helper_station(chosen_article), word_station(word)]]
end

def subject_phrase(word)
  if name_word?(word)
    return [title_word(target_word(word)), [word_station(word, title_word(target_word(word)))]]
  end

  if pronoun_word?(word)
    return [title_word(normalized_word(word)), [word_station(word, title_word(normalized_word(word)))]]
  end

  text, stations = noun_phrase(word, "the")
  [title_word(text), [helper_station("The"), *stations.drop(1)]]
end

def build_sentence(id, text, stations, selected_words)
  {
    "id" => id,
    "text" => text,
    "wordIds" => stations.select { |station| station["wordId"] }.map { |station| station["wordId"] },
    "stations" => stations,
    "_selectedWords" => selected_words
  }
end

def build_name_pair_sentence(level_id, index, words)
  first = take_word(words) { |word| name_word?(word) }
  return nil unless first

  second = take_word(words, [first["id"]]) { |word| name_word?(word) }
  connector = take_word(words, [first["id"], second&.fetch("id")].compact) { |word| normalized_word(word) == "and" }
  return nil unless second && connector

  build_sentence(
    "#{level_id}-sentence-#{index}",
    "#{title_word(target_word(first))} #{normalized_word(connector)} #{title_word(target_word(second))} are friends.",
    [
      word_station(first, title_word(target_word(first))),
      word_station(connector),
      word_station(second, title_word(target_word(second))),
      helper_station("are"),
      helper_station("friends")
    ],
    [first, connector, second]
  )
end

def build_noun_triplet_sentence(level_id, index, words)
  first = take_word(words) { |word| object_noun_word?(word) }
  return nil unless first
  return nil if semantic_bucket(first) == "generic"

  second = take_same_bucket_word(words, first, [first["id"]]) { |word| object_noun_word?(word) }
  third = take_same_bucket_word(words, first, [first["id"], second&.fetch("id")].compact) { |word| object_noun_word?(word) }
  return nil unless second && third

  first_text, first_stations = noun_phrase(first)
  second_text, second_stations = noun_phrase(second)
  third_text, third_stations = noun_phrase(third)

  build_sentence(
    "#{level_id}-sentence-#{index}",
    "I can see #{first_text}, #{second_text}, and #{third_text}.",
    [
      helper_station("I"),
      helper_station("can"),
      helper_station("see"),
      *first_stations,
      *second_stations,
      helper_station("and"),
      *third_stations
    ],
    [first, second, third]
  )
end

def build_verb_triplet_sentence(level_id, index, words)
  first = take_word(words) { |word| verb_word?(word) }
  return nil unless first

  second = take_related_word(words, first, [first["id"]]) { |word| verb_word?(word) }
  third = take_related_word(words, first, [first["id"], second&.fetch("id")].compact) { |word| verb_word?(word) }
  return nil unless second && third

  build_sentence(
    "#{level_id}-sentence-#{index}",
    "We can #{normalized_word(first)}, #{normalized_word(second)}, and #{normalized_word(third)} today.",
    [
      helper_station("We"),
      helper_station("can"),
      word_station(first),
      word_station(second),
      helper_station("and"),
      word_station(third),
      helper_station("today")
    ],
    [first, second, third]
  )
end

def build_subject_verb_prep_noun_sentence(level_id, index, words)
  subject = take_word(words) { |word| subject_word?(word) }
  return nil unless subject

  verb = take_word(words, [subject["id"]]) { |word| verb_word?(word) }
  prep = take_word(words, [subject["id"], verb&.fetch("id")].compact) { |word| useful_preposition_word?(word) }
  noun = take_word(words, [subject["id"], verb&.fetch("id"), prep&.fetch("id")].compact) { |word| scene_object_word?(word) }
  return nil unless verb && prep && noun

  subject_text, subject_stations = subject_phrase(subject)
  noun_text, noun_stations = noun_phrase(noun)

  build_sentence(
    "#{level_id}-sentence-#{index}",
    "#{subject_text} can #{normalized_word(verb)} #{normalized_word(prep)} #{noun_text}.",
    [*subject_stations, helper_station("can"), word_station(verb), word_station(prep), *noun_stations],
    [subject, verb, prep, noun]
  )
end

def build_subject_verb_noun_sentence(level_id, index, words)
  subject = take_word(words) { |word| subject_word?(word) }
  return nil unless subject

  verb = take_word(words, [subject["id"]]) { |word| verb_word?(word) }
  noun = take_word(words, [subject["id"], verb&.fetch("id")].compact) { |word| scene_object_word?(word) }
  return nil unless verb && noun

  subject_text, subject_stations = subject_phrase(subject)
  noun_text, noun_stations = noun_phrase(noun)

  build_sentence(
    "#{level_id}-sentence-#{index}",
    "#{subject_text} can #{normalized_word(verb)} #{noun_text}.",
    [*subject_stations, helper_station("can"), word_station(verb), *noun_stations],
    [subject, verb, noun]
  )
end

def build_det_adj_noun_sentence(level_id, index, words)
  det = take_word(words) { |word| determiner_word?(word) }
  return nil unless det

  adj = take_word(words, [det["id"]]) { |word| adjective_word?(word) }
  noun = take_word(words, [det["id"], adj&.fetch("id")].compact) { |word| object_noun_word?(word) }
  return nil unless adj && noun

  build_sentence(
    "#{level_id}-sentence-#{index}",
    "#{title_word(normalized_word(det))} #{normalized_word(adj)} #{normalized_word(noun)} is here.",
    [
      word_station(det, title_word(normalized_word(det))),
      word_station(adj),
      word_station(noun),
      helper_station("is"),
      helper_station("here")
    ],
    [det, adj, noun]
  )
end

def build_adj_noun_sentence(level_id, index, words)
  adj = take_word(words) { |word| adjective_word?(word) }
  return nil unless adj

  noun = take_related_word(words, adj, [adj["id"]]) { |word| object_noun_word?(word) }
  return nil unless noun

  noun_text, noun_stations = noun_phrase(noun, "the")
  build_sentence(
    "#{level_id}-sentence-#{index}",
    "#{title_word(noun_text)} is #{normalized_word(adj)}.",
    [helper_station("The"), *noun_stations.drop(1), helper_station("is"), word_station(adj)],
    [noun, adj]
  )
end

def build_preposition_scene_sentence(level_id, index, words)
  noun_one = take_word(words) { |word| scene_object_word?(word) }
  return nil unless noun_one

  prep = take_word(words, [noun_one["id"]]) { |word| useful_preposition_word?(word) }
  noun_two = take_related_word(words, noun_one, [noun_one["id"], prep&.fetch("id")].compact) { |word| scene_object_word?(word) }
  return nil unless prep && noun_two

  first_text, first_stations = noun_phrase(noun_one, "the")
  second_text, second_stations = noun_phrase(noun_two, "the")

  build_sentence(
    "#{level_id}-sentence-#{index}",
    "#{title_word(first_text)} is #{normalized_word(prep)} #{second_text}.",
    [helper_station("The"), *first_stations.drop(1), helper_station("is"), word_station(prep), helper_station("the"), *second_stations.drop(1)],
    [noun_one, prep, noun_two]
  )
end

def build_noun_pair_sentence(level_id, index, words)
  first = take_word(words) { |word| object_noun_word?(word) }
  return nil unless first

  second = take_related_word(words, first, [first["id"]]) { |word| object_noun_word?(word) }
  return nil unless second

  connector = take_word(words, [first["id"], second["id"]]) { |word| normalized_word(word) == "and" }
  first_text, first_stations = noun_phrase(first)
  second_text, second_stations = noun_phrase(second)

  stations = [helper_station("I"), helper_station("can"), helper_station("see"), *first_stations]
  text = "I can see #{first_text} "
  selected_words = [first]

  if connector
    text += "#{normalized_word(connector)} #{second_text}."
    stations << word_station(connector)
    selected_words << connector
  else
    text += "and #{second_text}."
    stations << helper_station("and")
  end

  stations.concat(second_stations)
  selected_words << second

  build_sentence("#{level_id}-sentence-#{index}", text, stations, selected_words)
end

def build_subject_verb_sentence(level_id, index, words)
  subject = take_word(words) { |word| subject_word?(word) }
  return nil unless subject

  verb = take_word(words, [subject["id"]]) { |word| verb_word?(word) }
  return nil unless verb

  adverb = take_word(words, [subject["id"], verb["id"]]) { |word| adverb_word?(word) }
  subject_text, subject_stations = subject_phrase(subject)
  stations = [*subject_stations, helper_station("can"), word_station(verb)]
  text = "#{subject_text} can #{normalized_word(verb)}"
  selected_words = [subject, verb]

  if adverb
    text += " #{normalized_word(adverb)}."
    stations << word_station(adverb)
    selected_words << adverb
  else
    text += "."
  end

  build_sentence("#{level_id}-sentence-#{index}", text, stations, selected_words)
end

def build_question_sentence(level_id, index, words)
  question = take_word(words) { |word| question_word?(word) }
  return nil unless question

  noun = take_word(words, [question["id"]]) { |word| object_noun_word?(word) }
  return nil unless noun

  noun_text, noun_stations = noun_phrase(noun, "the")
  build_sentence(
    "#{level_id}-sentence-#{index}",
    "#{title_word(normalized_word(question))} can you see #{noun_text}?",
    [word_station(question, title_word(normalized_word(question))), helper_station("can"), helper_station("you"), helper_station("see"), *noun_stations],
    [question, noun]
  )
end

def fallback_sentence_text(word)
  lowered = normalized_word(word)

  if verb_word?(word)
    "Please #{lowered}."
  elsif adjective_word?(word)
    "It is #{lowered}."
  elsif adverb_word?(word)
    lowered == "again" ? "Please try again." : "Do it #{lowered}."
  elsif preposition_word?(word)
    "Look #{lowered} the picture."
  elsif connector_word?(word)
    "You can smile #{lowered} wave."
  elsif determiner_word?(word)
    "This is #{lowered} word."
  else
    text, = noun_phrase(word)
    "I can see #{text}."
  end
end

def fallback_stations(word)
  lowered = normalized_word(word)

  if verb_word?(word)
    [helper_station("Please"), word_station(word)]
  elsif adjective_word?(word)
    [helper_station("It"), helper_station("is"), word_station(word)]
  elsif adverb_word?(word)
    lowered == "again" ? [helper_station("Please"), helper_station("try"), word_station(word)] : [helper_station("Do"), helper_station("it"), word_station(word)]
  elsif preposition_word?(word)
    [helper_station("Look"), word_station(word), helper_station("the"), helper_station("picture")]
  elsif connector_word?(word)
    [helper_station("You"), helper_station("can"), helper_station("smile"), word_station(word), helper_station("wave")]
  elsif determiner_word?(word)
    [helper_station("This"), helper_station("is"), word_station(word), helper_station("word")]
  else
    text, stations = noun_phrase(word)
    raise "unexpected noun phrase #{text}" if stations.empty?

    [helper_station("I"), helper_station("can"), helper_station("see"), *stations]
  end
end

def build_single_word_sentence(level_id, index, words)
  word = words.first
  build_sentence(
    "#{level_id}-sentence-#{index}",
    fallback_sentence_text(word),
    fallback_stations(word),
    [word]
  )
end

BUILDERS = [
  method(:build_name_pair_sentence),
  method(:build_noun_triplet_sentence),
  method(:build_verb_triplet_sentence),
  method(:build_subject_verb_prep_noun_sentence),
  method(:build_subject_verb_noun_sentence),
  method(:build_det_adj_noun_sentence),
  method(:build_adj_noun_sentence),
  method(:build_preposition_scene_sentence),
  method(:build_noun_pair_sentence),
  method(:build_subject_verb_sentence),
  method(:build_question_sentence),
  method(:build_single_word_sentence)
].freeze

def generate_level(level)
  words = level.fetch("words").sort_by { |word| planning_key(word) }
  sentences = []
  sentence_index = 1

  until words.empty?
    draft = BUILDERS.lazy.map { |builder| builder.call(level.fetch("id"), sentence_index, words) }.find(&:itself)
    raise "failed to build sentence for #{level.fetch('id')}" unless draft

    sentences << draft.reject { |key, _| key == "_selectedWords" }
    words = remove_words(words, draft.fetch("_selectedWords"))
    sentence_index += 1
  end

  {
    "levelId" => level.fetch("id"),
    "difficulty" => level.fetch("difficulty"),
    "sentences" => sentences
  }
end

word_bank = JSON.parse(File.read(WORD_BANK_PATH))
sentence_bank = word_bank.map { |level| generate_level(level) }
File.write(SENTENCE_BANK_PATH, JSON.pretty_generate(sentence_bank) + "\n")
