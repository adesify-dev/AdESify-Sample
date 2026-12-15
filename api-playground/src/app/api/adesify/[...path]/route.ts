import { NextRequest, NextResponse } from "next/server";

const ENGINE_BASE_URL =
  process.env.ADESIFY_ENGINE_URL || "http://localhost:18080";
const ENGINE_JWT_TOKEN = process.env.ADESIFY_JWT_TOKEN || "";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  const endpointPath = "/" + path.join("/");
  const targetUrl = `${ENGINE_BASE_URL}${endpointPath}`;

  const clientAppKey =
    request.headers.get("x-app-key") ||
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
    "";

  try {
    const headers: Record<string, string> = {
      Accept: "application/json",
    };

    const token = clientAppKey || ENGINE_JWT_TOKEN;
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
      headers["X-App-Key"] = token;
    }

    const res = await fetch(targetUrl, {
      method: "GET",
      headers,
      cache: "no-store",
    });

    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (err) {
    return NextResponse.json(
      {
        status: "DOWN",
        ready: false,
        reason: `Cannot connect to adesify-pades at ${targetUrl}. Ensure the Docker container is running (${
          err instanceof Error ? err.message : "Connection refused"
        }).`,
      },
      { status: 503 }
    );
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  const endpointPath = "/" + path.join("/");
  const targetUrl = `${ENGINE_BASE_URL}${endpointPath}`;
  const body = await request.json().catch(() => ({}));

  const clientAppKey =
    request.headers.get("x-app-key") ||
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
    "";

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };

    const token = clientAppKey || ENGINE_JWT_TOKEN;
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
      headers["X-App-Key"] = token;
    }

    const res = await fetch(targetUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });

    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (err) {
    return NextResponse.json(
      {
        statusCode: 503,
        status: "SERVICE_UNAVAILABLE",
        message: `Cannot connect to adesify-pades at ${targetUrl}. Ensure 'docker compose up -d' is running (${
          err instanceof Error ? err.message : "Connection refused"
        }).`,
      },
      { status: 503 }
    );
  }
}
