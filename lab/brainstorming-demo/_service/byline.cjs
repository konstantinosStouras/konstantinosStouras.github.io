'use strict'

// This file stays outside the main site's publish directory.
const authors = `<div class="authors">
<div><a href="mailto:sanaz_behrooz@student.ie.edu">Sanaz Behrooz</a><small>PhD student<br>IE University</small></div>
<div><a href="mailto:jeeva.somasundaram@ie.edu">Jeeva Somasundaram</a><small>Associate Professor of Decision Sciences<br>IE University</small></div>
<div><a href="mailto:konstantinos.stouras@ucd.ie">Konstantinos I. Stouras</a><small>Assistant Professor of Operations Management<br>University College Dublin</small></div>
</div>`

function addByline(html){
  if (!html.includes('</h1>') || html.includes('class="authors"'))throw Error('Invalid welcome template')
  return html.replace('</h1>', '</h1>\n'+authors)
}
module.exports={addByline}
