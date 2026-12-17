import axios from "axios";
import { clearAuthStorage, getStoredTokens, setStoredTokens } from "./authStorage";

const BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api";

const apiClient = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

const PUBLIC_AUTH_PATHS = ["/auth/login/", "/auth/refresh/"];

function isPublicAuthRequest(url = "") {
  return PUBLIC_AUTH_PATHS.some((path) => url.includes(path));
}

let refreshPromise = null;

async function refreshAccessToken() {
  const { refresh } = getStoredTokens();
  if (!refresh) {
    throw new Error("No refresh token available.");
  }

  const response = await axios.post(
    `${BASE_URL}/auth/refresh/`,
    { refresh },
    {
      timeout: 15000,
      headers: { "Content-Type": "application/json" },
    }
  );
  const nextAccess = response.data?.access || "";
  const nextRefresh = response.data?.refresh || refresh;
  if (!nextAccess) {
    throw new Error("Refresh response did not include an access token.");
  }
  setStoredTokens({ access: nextAccess, refresh: nextRefresh });
  return nextAccess;
}

apiClient.interceptors.request.use(
  (config) => {
    if (!isPublicAuthRequest(config.url)) {
      const { access } = getStoredTokens();
      if (access) {
        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${access}`;
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error?.config;
    const statusCode = error?.response?.status;

    if (
      statusCode === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !isPublicAuthRequest(originalRequest.url)
    ) {
      const { refresh } = getStoredTokens();
      if (!refresh) {
        return Promise.reject(error);
      }

      originalRequest._retry = true;
      try {
        if (!refreshPromise) {
          refreshPromise = refreshAccessToken().finally(() => {
            refreshPromise = null;
          });
        }
        const nextAccess = await refreshPromise;
        originalRequest.headers = originalRequest.headers || {};
        originalRequest.headers.Authorization = `Bearer ${nextAccess}`;
        return apiClient(originalRequest);
      } catch (refreshError) {
        clearAuthStorage();
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("guestra:auth-expired"));
        }
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

export default apiClient;
