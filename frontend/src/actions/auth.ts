import { z } from "zod";
import { ENDPOINTS } from "@/constants/endpoints";
import { myFetch } from "@/lib/my-fetch";

const loginResponseSchema = z.object({
	access_token: z.string().min(1),
	token_type: z.string(),
	must_change_password: z.boolean(),
});

export type LoginCredentials = {
	username: string;
	password: string;
};

export type LoginResponse = z.infer<typeof loginResponseSchema>;

export async function login(
	credentials: LoginCredentials,
): Promise<LoginResponse> {
	const response = await myFetch(ENDPOINTS.LOGIN, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
		},
		body: JSON.stringify(credentials),
	});

	return loginResponseSchema.parse(response);
}
