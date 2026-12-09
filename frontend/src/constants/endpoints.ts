import { env } from "@/env";

const API_URL = env.NEXT_PUBLIC_API_URL.replace(/\/+$/, "");

export const ENDPOINTS = {
	API_URL,
	LOGIN: `${API_URL}/auth/login`,
};
