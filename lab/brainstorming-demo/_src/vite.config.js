export default {
  base:'./',
  esbuild:{jsx:'automatic'},
  build:{outDir:'../_artifacts/main',emptyOutDir:true,modulePreload:false,
    rollupOptions:{input:['demo.html','index.html']}}
}
