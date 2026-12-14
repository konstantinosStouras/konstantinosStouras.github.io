export default {
  base:'./',
  esbuild:{jsx:'automatic'},
  build:{outDir:'..',emptyOutDir:false,modulePreload:false,
    rollupOptions:{input:['demo.html','index.html']}}
}
