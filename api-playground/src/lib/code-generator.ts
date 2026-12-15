/**
 * Multi-language SDK & HTTP snippet generator for the Developer Inspector Panel.
 * Helps developers immediately copy working integration code for their stack.
 */

export type SnippetLanguage = "curl" | "typescript" | "java" | "python";

/**
 * Truncates long Base64 PDF strings for readable display in the inspector
 */
export function formatPayloadForDisplay(payload: unknown, truncateBase64 = true): string {
  if (!payload) return "";
  return JSON.stringify(
    payload,
    (key, value) => {
      if (
        truncateBase64 &&
        typeof value === "string" &&
        (key === "base64" || key === "value" || key === "signatureBase64") &&
        value.length > 90
      ) {
        return `${value.slice(0, 48)}... [Base64 ${value.length} chars]`;
      }
      return value;
    },
    2
  );
}

export function generateCodeSnippet(
  language: SnippetLanguage,
  endpoint: string,
  method: "GET" | "POST",
  payload: unknown,
  appKey = "",
  engineBaseUrl = "http://localhost:18080"
): string {
  const url = `${engineBaseUrl}${endpoint}`;
  const formattedJson = formatPayloadForDisplay(payload, true);
  const tokenDisplay = appKey ? appKey : "$ADESIFY_APP_KEY";

  switch (language) {
    case "curl": {
      if (method === "GET") {
        return `curl -X GET "${url}" \\\n  -H "Accept: application/json" \\\n  -H "X-App-Key: ${tokenDisplay}"`;
      }
      return `curl -X POST "${url}" \\\n  -H "Content-Type: application/json" \\\n  -H "X-App-Key: ${tokenDisplay}" \\\n  -d '${formattedJson}'`;
    }

    case "typescript": {
      if (method === "GET") {
        return `const response = await fetch("${url}", {
  method: "GET",
  headers: {
    "Accept": "application/json",
    "X-App-Key": ${appKey ? `"${appKey}"` : 'process.env.ADESIFY_APP_KEY || ""'},
  },
});

const result = await response.json();
console.log("AdESify Response:", result);`;
      }
      return `const payload = ${formattedJson};

const response = await fetch("${url}", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "X-App-Key": ${appKey ? `"${appKey}"` : 'process.env.ADESIFY_APP_KEY || ""'},
  },
  body: JSON.stringify(payload),
});

if (!response.ok) {
  const err = await response.json();
  throw new Error(\`AdESify HTTP \${response.status}: \${err.message || "Request failed"}\`);
}

const { data } = await response.json();
console.log("Processed Document Result:", data);`;
    }

    case "java": {
      const escapedJson = formattedJson
        .split("\n")
        .map((line) => `            ${line}`)
        .join("\n");
      return `import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

public class AdESifyClientExample {
    public static void main(String[] args) throws Exception {
        HttpClient client = HttpClient.newHttpClient();
        String jsonPayload = """
${escapedJson}
            """;

        HttpRequest request = HttpRequest.newBuilder()
            .uri(URI.create("${url}"))
            .header("Content-Type", "application/json")
            .header("X-App-Key", ${appKey ? `"${appKey}"` : 'System.getenv("ADESIFY_APP_KEY")'})
            .${method === "GET" ? "GET()" : "POST(HttpRequest.BodyPublishers.ofString(jsonPayload))"}
            .build();

        HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
        System.out.println("HTTP Status: " + response.statusCode());
        System.out.println("Body: " + response.body());
    }
}`;
    }

    case "python": {
      return `import os
import requests

url = "${url}"
headers = {
    "Content-Type": "application/json",
    "X-App-Key": ${appKey ? `"${appKey}"` : 'os.getenv("ADESIFY_APP_KEY", "")'}
}
${method === "GET"
          ? `response = requests.get(url, headers=headers)`
          : `payload = ${formattedJson
            .replace(/\btrue\b/g, "True")
            .replace(/\bfalse\b/g, "False")
            .replace(/\bnull\b/g, "None")}

response = requests.post(url, json=payload, headers=headers)`
        }
print(f"Status: {response.status_code}")
print(response.json())`;
    }
  }
}
