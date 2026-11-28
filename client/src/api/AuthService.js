const API_URL = 'http://localhost:3000/api/auth';

export const NETWORK_ERROR_MESSAGE = "Can't reach the server. Check your connection and try again.";

/**
 * One user-facing message for any failure: the server's own message when
 * there is one, the network copy when the server was not reached.
 */
export function apiErrorMessage(error) {
  const serverMessage = error && error.response && error.response.data && error.response.data.message;
  if (serverMessage) return serverMessage;
  if (error instanceof TypeError) return NETWORK_ERROR_MESSAGE;
  if (error && error.isAxiosError && !error.response) return NETWORK_ERROR_MESSAGE;
  if (error && error.message) return error.message;
  return NETWORK_ERROR_MESSAGE;
}

async function postJson(path, body, fallbackMessage) {
  try {
    const response = await fetch(`${API_URL}/${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.message || fallbackMessage);
    }
    return result;
  } catch (error) {
    throw new Error(apiErrorMessage(error));
  }
}

// Resolves { message, token }.
export function registerUser(userData) {
  return postJson('register', userData, 'Registration failed');
}

// Resolves the login result (e.g., token).
export function loginUser(userData) {
  return postJson('login', userData, 'Login failed');
}

/**
 * Ask the server whether a username / email is taken. Never throws: the
 * check is advisory and must not block sign-up.
 */
export async function checkAvailability({ username, email } = {}) {
  try {
    const params = new URLSearchParams();
    if (username) params.set('username', username);
    if (email) params.set('email', email);
    const response = await fetch(`${API_URL}/availability?${params.toString()}`);
    if (!response.ok) return {};
    const result = await response.json();
    return result && typeof result === 'object' ? result : {};
  } catch (error) {
    return {};
  }
}
