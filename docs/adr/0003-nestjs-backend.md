# ADR-0003: NestJS (Fastify adapter) + nestjs-zod

- **Status:** Accepted · 2026-11-28

## Context

We need a server framework for a modular monolith with REST and WebSocket. Technically Fastify + Zod is
slightly ahead (≈4.5 vs ≈4.2, see [01-stack.md](../01-stack.md) §2). But NestJS offers a module system
that maps onto bounded contexts, consistent AI-generated code and in-demand experience. Angular
experience helps in reading Nest code.

## Decision

NestJS with the following constraints:

- `@nestjs/platform-fastify` as the HTTP engine;
- `nestjs-zod`: Zod schemas from `@edgepong/contracts` are the only source of DTOs; no class-validator;
- `@nestjs/platform-ws` (`ws`) instead of socket.io;
- Nest decorators and DI only in `interface/`, `infrastructure/` and `*.module.ts`;
  `domain/` and `application/` are plain classes and functions, wired into Nest providers via factories;
- OpenAPI generated from Zod schemas (`@nestjs/swagger` + `nestjs-zod`).

## Consequences

- ➕ Structural conventions out of the box; guards/pipes/filters for cross-cutting concerns.
- ➕ Predictable, consistent AI-generated code.
- ➖ More boilerplate and DI "magic"; lifecycle debugging is harder.
- ➖ Vitest tests need the SWC plugin for decorator metadata.

## When to revisit

If Nest starts dictating the shape of domain code or gets in the way of the WS protocol — moving to
Fastify touches only `interface/` and `*.module.ts`; the domain and use cases stay unchanged.
