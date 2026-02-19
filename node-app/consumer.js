const fastify = require("fastify")();
const fetch = require("node-fetch");

const HOST = "127.0.0.1";
const PORT = 3000;
const TARGET = "localhost:4000";

const log = require("./logstash");

(async () => {
  fastify.addHook("onRequest", async (req) => {
    log("info", "request-incoming", {
      path: req.url,
      method: req.method,
      ip: req.ip,
      ua: req.headers["user-agent"] || null,
    });
  });

  fastify.setErrorHandler(async (error, req) => {
    log("error", "request-failure", {
      stack: error.stack,
      path: req.url,
      method: req.method,
    });

    return { error: error.message };
  });

  fastify.get("/", async () => {
    const url = `http://${TARGET}/recipes/42`;

    log("info", "request-outgoing", {
      url,
      svc: "recipe-api",
    });

    const res = await fetch(url);
    const data = await res.json();

    return {
      consumer_pid: process.pid,
      producer_data: data,
    };
  });

  fastify.get("/error", async () => {
    throw new Error("oh no");
  });

  await fastify.listen({ port: PORT, host: HOST });

  log("verbose", "listen", {
    host: HOST,
    port: PORT,
  });
})();
