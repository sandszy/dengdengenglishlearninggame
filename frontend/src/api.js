const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

async function handleResponse(response) {
  if (!response.ok) {
    throw new Error(`Request failed with status ${response.status}`);
  }

  return response.json();
}

export async function fetchLevels() {
  const response = await fetch(`${API_BASE}/api/levels`);
  return handleResponse(response);
}

export async function fetchLevel(levelId) {
  const response = await fetch(`${API_BASE}/api/levels/${levelId}`);
  return handleResponse(response);
}

export async function checkWord(levelId, wordId, letters) {
  const response = await fetch(`${API_BASE}/api/levels/${levelId}/check`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ wordId, letters })
  });

  return handleResponse(response);
}

export async function fetchProgress() {
  const response = await fetch(`${API_BASE}/api/progress`);
  return handleResponse(response);
}

export async function saveProgress(update) {
  const response = await fetch(`${API_BASE}/api/progress`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(update)
  });

  return handleResponse(response);
}

export async function fetchSaveSlots() {
  const response = await fetch(`${API_BASE}/api/save-slots`);
  return handleResponse(response);
}

export async function saveSlot(payload) {
  const response = await fetch(`${API_BASE}/api/save-slots`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });

  return handleResponse(response);
}

export async function deleteSaveSlot(slotID) {
  const response = await fetch(`${API_BASE}/api/save-slots/${slotID}`, {
    method: "DELETE"
  });

  return handleResponse(response);
}
