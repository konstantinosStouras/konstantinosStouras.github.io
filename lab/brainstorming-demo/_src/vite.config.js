import {studyTitle} from './title.js'
export default {
  base:'./',
  plugins:[{
    name:'study-title',
    transformIndexHtml(html){
      const escaped=studyTitle.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
      return html.replaceAll('__STUDY_TITLE__',()=>escaped)
    }
  }],
  esbuild:{jsx:'automatic'},
  build:{outDir:'../_artifacts/main',emptyOutDir:true,modulePreload:false,
    rollupOptions:{input:['demo.html','index.html']}}
}
