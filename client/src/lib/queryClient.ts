import { QueryClient, QueryFunction } from "@tanstack/react-query";

/** Thrown for non-2xx responses. `message` reads "400: Human readable text"; `data` is the parsed JSON body. */
export class ApiError extends Error {
  status: number;
  data: any;
  constructor(status: number, message: string, data: any) {
    super(`${status}: ${message}`);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

async function throwIfResNotOk(res: Response) {
  if (!res.ok) {
    const text = (await res.text()) || res.statusText;
    let data: any = null;
    let message = text;
    try {
      data = JSON.parse(text);
      if (data && typeof data.message === "string") message = data.message;
    } catch {
      // Not JSON: keep the raw text
    }
    throw new ApiError(res.status, message, data);
  }
}

export async function apiRequest(
  url: string,
  options?: {
    method?: string;
    body?: string | any;
    headers?: Record<string, string>;
  }
): Promise<any> {
  const requestBody = options?.body;
  let finalBody: string | undefined;

  if (requestBody) {
    if (typeof requestBody === 'string') {
      finalBody = requestBody;
    } else {
      finalBody = JSON.stringify(requestBody);
    }
  }

  const res = await fetch(url, {
    method: options?.method || "GET",
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
    body: finalBody,
    credentials: "include",
  });

  await throwIfResNotOk(res);
  return res.json();
}

type UnauthorizedBehavior = "returnNull" | "throw";
export const getQueryFn: <T>(options: {
  on401: UnauthorizedBehavior;
}) => QueryFunction<T> =
  ({ on401: unauthorizedBehavior }) =>
  async ({ queryKey }) => {
    const res = await fetch(queryKey[0] as string, {
      credentials: "include",
    });

    if (unauthorizedBehavior === "returnNull" && res.status === 401) {
      return null;
    }

    await throwIfResNotOk(res);
    return await res.json();
  };

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: getQueryFn({ on401: "returnNull" }),
      refetchInterval: false,
      refetchOnWindowFocus: false,
      staleTime: 5 * 60 * 1000, // 5 minutes
      retry: false,
    },
    mutations: {
      retry: false,
    },
  },
});
