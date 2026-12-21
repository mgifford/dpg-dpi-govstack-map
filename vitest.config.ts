import { getViteConfig } from "astro/config";

// getViteConfig adds Astro's Vite plugins, so tests can render .astro components with the
// Container API. Tests that import only TypeScript are unaffected.
export default getViteConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["tests/**/*.test.ts"],
    coverage: {
      reporter: ["text", "lcov"],
      include: ["src/lib/**", "scripts/lib/**"]
    }
  },
  resolve: {
    // Allow "*.js" extension imports from TypeScript source (used in scripts)
    extensions: [".ts", ".js"]
  }
});
