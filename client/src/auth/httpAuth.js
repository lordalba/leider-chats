import { hasUsableToken } from "@/workspaces/socketCall";

function authorizationOf(config) {
  const headers = (config && config.headers) || {};
  return headers.Authorization || headers.authorization || "";
}

/**
 * Axios response interceptor: a 401 on a request that carried a usable bearer
 * token (and is not an /api/auth/ call) means the session expired.
 * Always re-rejects so callers still see the error.
 */
export function installAuthInterceptor(axiosInstance, onExpired) {
  return axiosInstance.interceptors.response.use(
    (response) => response,
    (error) => {
      const status = error && error.response && error.response.status;
      const config = error && error.config;
      if (status === 401 && config) {
        const token = String(authorizationOf(config)).replace(/^Bearer\s+/i, "");
        const url = String(config.url || "");
        if (hasUsableToken(token) && !url.includes("/api/auth/")) {
          onExpired();
        }
      }
      return Promise.reject(error);
    }
  );
}
