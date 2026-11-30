/* T02: JS local model must agree with the server's atomic group contract.
 * Runs with Node.js built-ins only. No browser, network, secrets or mutation.
 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const modulePath = path.resolve(__dirname, '../../static/ui/builder-edit-model.js');
const context = vm.createContext({ structuredClone });
vm.runInContext(
  fs.readFileSync(modulePath, 'utf8') + '\nthis.ModelUnderTest = BuilderWorkingPage;',
  context,
  { filename: modulePath },
);
const Model = context.ModelUnderTest;

function block(id, x) {
  return {
    id, definition: { scope: 'global', key: 'text', version: 1 },
    props: { text: id }, children: [],
    placement: { base: { mode: 'free', x, y: 10, width: 40, height: 80, z: 0 } },
  };
}
function fixture() {
  return new Model({
    page: {
      id: 'page-1', sections: [
        { id: 'section-1', layout: { base: { display: 'stack' } },
          blocks: [block('a', 0), block('b', 55)] },
        { id: 'section-2', layout: { base: { display: 'stack' } }, blocks: [] },
      ],
    },
    definitions: [
      { scope: 'global', key: 'text', version: 1, renderer: 'text', label: 'Texte' },
    ],
    medias: [],
  });
}
const group = {
  action: 'gesture_group',
  steps: [
    { action: 'block_place', id: 'a', format: 'base', patch: { x: 55 } },
    { action: 'block_place', id: 'b', format: 'base', patch: { x: 0 } },
  ],
};
const m = fixture();
m.preview(group);
assert.equal(m.page.sections[0].blocks[0].placement.base.x, 0);
assert.equal(m.history.length, 0);
m.commit(group, 'b');
assert.deepEqual(m.page.sections[0].blocks.map(b => b.placement.base.x), [55, 0]);
assert.equal(m.history.length, 1);
assert.equal(m.cursor, 1);
m.step(-1);
assert.deepEqual(m.page.sections[0].blocks.map(b => b.placement.base.x), [0, 55]);
m.step(1);
assert.deepEqual(m.page.sections[0].blocks.map(b => b.placement.base.x), [55, 0]);

const invalid = fixture();
const bad = {
  action: 'gesture_group', steps: [
    { action: 'block_place', id: 'a', format: 'base', patch: { x: 55 } },
    { action: 'block_place', id: 'b', format: 'base', patch: { x: 55 } },
  ],
};
assert.throws(() => invalid.commit(bad, 'b'));
assert.deepEqual(invalid.page.sections[0].blocks.map(b => b.placement.base.x), [0, 55]);
assert.equal(invalid.history.length, 0);
assert.throws(() => invalid.commit({
  action: 'gesture_group', steps: [
    group.steps[0], { action: 'block_remove', id: 'b', confirmed: true },
  ],
}, 'a'));
assert.equal(invalid.history.length, 0);

const transfer = fixture();
transfer.commit({
  action: 'gesture_group', steps: [
    { action: 'block_place', id: 'a', format: 'base', patch: {},
      parent: 'section-2', before: null },
    { action: 'block_place', id: 'b', format: 'base', patch: {},
      parent: 'section-1', before: null },
  ],
}, 'b');
assert.deepEqual(transfer.page.sections[0].blocks.map(b => b.id), ['b']);
assert.deepEqual(transfer.page.sections[1].blocks.map(b => b.id), ['a']);
transfer.step(-1);
assert.deepEqual(transfer.page.sections[0].blocks.map(b => b.id), ['a', 'b']);

// The new library tile and section handles reuse these existing commands.
const sections = fixture();
sections.commit({action:'section_add', local_id:'new-section', before:'section-2'}, 'new-section');
assert.deepEqual(sections.page.sections.map(s=>s.id), ['section-1','new-section','section-2']);
sections.commit({action:'section_move', id:'section-2', before:'section-1'}, 'section-2');
assert.deepEqual(sections.page.sections.map(s=>s.id), ['section-2','section-1','new-section']);
sections.step(-1);
assert.deepEqual(sections.page.sections.map(s=>s.id), ['section-1','new-section','section-2']);
sections.step(-1);
assert.deepEqual(sections.page.sections.map(s=>s.id), ['section-1','section-2']);
assert.deepEqual(sections.page.sections[0].blocks.map(b=>b.id), ['a','b']);
sections.step(1);
sections.step(1);
assert.deepEqual(sections.page.sections.map(s=>s.id), ['section-2','section-1','new-section']);

// Inline text editing uses one block_edit gesture and preserves the placement.
const inlineData = structuredClone(fixture().data);
inlineData.page.sections[0].blocks[0].definition.key = 'heading';
inlineData.page.sections[0].blocks[0].props = {text:'Ancien titre',level:2};
inlineData.definitions.push({scope:'global',key:'heading',version:1,renderer:'heading',label:'Titre'});
const inline = new Model(inlineData);
const heading = inline.page.sections[0].blocks[0];
const beforeEdit = structuredClone(heading);
const edit = {action:'block_edit',id:heading.id,definition:heading.definition,
  props:{...heading.props,text:'Un titre plus long\nSur deux lignes'}};
inline.preview(edit);
assert.deepEqual(inline.page.sections[0].blocks[0],beforeEdit);
assert.equal(inline.history.length,0);
inline.commit(edit,heading.id);
assert.equal(inline.page.sections[0].blocks[0].props.text,edit.props.text);
assert.equal(inline.page.sections[0].blocks[0].props.level,2);
assert.equal(inline.page.sections[0].blocks[0].id,beforeEdit.id);
assert.deepEqual(inline.page.sections[0].blocks[0].placement,beforeEdit.placement);
inline.step(-1);
assert.deepEqual(inline.page.sections[0].blocks[0],beforeEdit);
inline.step(1);
assert.equal(inline.page.sections[0].blocks[0].props.text,edit.props.text);

// Compile the actual editor script without executing DOM code.
new vm.Script(fs.readFileSync(path.resolve(__dirname, '../../static/ui/builder-edit.js'), 'utf8'));
console.log('T02 JS atomic-gesture model and section commands: PASS');
