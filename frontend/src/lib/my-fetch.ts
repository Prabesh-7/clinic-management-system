function getErrorMessage(payload: unknown, status: number): string {
	if (typeof payload === "object" && payload !== null && "detail" in payload) {
		const detail = payload.detail;
		if (typeof detail === "string") {
			return detail;
		}
	}

	return `Request failed with status ${status}`;
}

export class ApiError extends Error {
	constructor(
		readonly status: number,
		readonly responseBody: unknown,
	) {
		super(getErrorMessage(responseBody, status));
		this.name = "ApiError";
	}
}

export async function myFetch(
	url: string,
	options: RequestInit,
): Promise<unknown> {
	const headers = new Headers(options.headers);
	headers.set("Accept", "application/json");

	const response = await fetch(url, { ...options, headers });
	const contentType = response.headers.get("content-type") ?? "";
	const payload: unknown = contentType.includes("application/json")
		? await response.json()
		: await response.text();

	if (!response.ok) {
		throw new ApiError(response.status, payload);
	}

	return payload;
}
