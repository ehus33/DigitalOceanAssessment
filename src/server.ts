import { createApp } from "./app";

const port = Number(process.env.PORT || 4000);
const host = process.env.BIND_HOST || "0.0.0.0";
const publicHost = process.env.PUBLIC_HOST;
const { server } = createApp();

server.listen(port, host, () => {
  console.log(`Batch service listening on http://${host}:${port}`);

  if (publicHost) {
    console.log(`Open http://${publicHost}:${port}`);
  }
});
