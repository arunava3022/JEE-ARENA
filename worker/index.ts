import { workspace } from "./workspace";
import { studentRequest } from "./student";
import { testRequest } from "./test-auth";
import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";

const worker = {
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    let cookie: string | null = null;
    if (env.ARENA_PORTAL === "student") {
      const route = new URL(request.url);
      if (route.pathname==="/workspace" || (["/api","/api/"].includes(route.pathname) &&
          (request.headers.get("x-arena-mode")==="teacher" || (request.method==="GET" && route.searchParams.has("teacher"))))) {
        const result = await workspace(request,env);
        if (result instanceof Response) return result;
        request = result;
      } else {
      const student = await studentRequest(request,env);
      if (student instanceof Response) return student;
      request = student.request;
      cookie = student.cookie;
      }
    } else {
    const checked = await testRequest(request, env.ARENA_TEST_USERS);
    if (checked instanceof Response) return checked;
    request = checked;
    if (new URL(request.url).pathname==="/workspace") return Response.json({legacy:true});
    }
    const path = new URL(request.url).pathname;
    if (path !== "/" && path !== "/api" && path !== "/api/") {
      const headers = new Headers(request.headers);
      for (const key of Array.from(headers.keys())) {
        if (key.startsWith("oai-authenticated-") || key === "cookie") headers.delete(key);
      }
      return env.ASSETS.fetch(new Request(request, {headers}));
    }
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    const result = await runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx));
    const response = new Response(result.body,result);
    if (cookie) response.headers.append("Set-Cookie",cookie);
    response.headers.set("Cache-Control","private, no-store");
    response.headers.set("Referrer-Policy","same-origin");
    return response;
  },
};

export default worker;
