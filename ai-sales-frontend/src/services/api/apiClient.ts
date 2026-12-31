import axios, { AxiosError, AxiosInstance, AxiosResponse } from "axios";
import { endSession, getToken } from "../../modules/auth/session";

export const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:8000";

export const axiosInstance: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 60000,
  headers: {
    "Content-Type": "application/json",
  },
});

axiosInstance.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Global response interceptor for logging & normalized errors
axiosInstance.interceptors.response.use(
  (response: AxiosResponse) => response,
  (error: AxiosError) => {
    // The login expired or was ended elsewhere
    if (error.response?.status === 401 && getToken()) endSession();

    // Standard error formatting
    let message = "An unexpected error occurred.";
    if (error.response?.data) {
      const data: any = error.response.data;
      message = data.message || data.error || message;
    } else if (error.message) {
      message = error.message;
    }
    return Promise.reject(new Error(message));
  }
);
