import { NextRequest, NextResponse } from "next/server";

const MOCK_PKI_URL =
  process.env.ADESIFY_MOCK_PKI_URL || "http://localhost:18081";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  const endpointPath = "/" + path.join("/");
  const targetUrl = `${MOCK_PKI_URL}${endpointPath}`;

  try {
    const res = await fetch(targetUrl, {
      method: "GET",
      cache: "no-store",
    });

    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (err) {
    return NextResponse.json(
      {
        status: "DOWN",
        message: `Cannot connect to adesify-mock-pki at ${targetUrl}. Ensure the Docker container is running (${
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
  const targetUrl = `${MOCK_PKI_URL}${endpointPath}`;
  const body = await request.json().catch(() => ({}));

  try {
    const res = await fetch(targetUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    const data = await res.json();
    return NextResponse.json(data, { status: res.status });
  } catch (err) {
    return NextResponse.json(
      {
        statusCode: 503,
        message: `Cannot connect to adesify-mock-pki at ${targetUrl}. Ensure 'docker compose up -d' is running (${
          err instanceof Error ? err.message : "Connection refused"
        }).`,
      },
      { status: 503 }
    );
  }
}
