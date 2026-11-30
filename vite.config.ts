import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" deixa o build funcionar em qualquer pasta do servidor.
// target es2015 mantém o app compatível com navegadores de tablets antigos.
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: { target: "es2015", cssTarget: "chrome61" },
});
