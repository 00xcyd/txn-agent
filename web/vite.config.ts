import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

const base = (process.env.OPS_BASE ?? '') as '' | `/${string}`;
const api = process.env.TXN_API ?? 'http://127.0.0.1:8080';

export default defineConfig({
	plugins: [
		sveltekit({
			preprocess: vitePreprocess(),
			adapter: adapter({ fallback: 'index.html', pages: process.env.OPS_OUT ?? 'build' }),
			paths: { base },
		})
	],
	server: {
		port: 5173,
		proxy: {
			'/healthz': api,
			'/v1': api
		}
	}
});
