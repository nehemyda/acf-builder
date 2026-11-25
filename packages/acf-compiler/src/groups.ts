/**
 * ACF field groups (local JSON) generated from the Design Spec schemas:
 *  - "Page sections": one Flexible Content field, one layout per section type
 *  - "Theme options": design tokens, header, footer
 */
import { BACKGROUNDS, PAGE_SECTION_TYPES, SECTION_FIELDS, SECTION_LABELS, SECTION_VARIANTS, Tokens, type SectionType } from "@acfb/design-spec";
import { CONTAINER_KINDS, SECTION_ROLES, SPACE } from "@acfb/design-spec";
import { fieldsFor, human, toJson, type AcfField } from "./fields";

const hidden = { width: "", class: "acfb-hidden", id: "" };
const choices = (xs: readonly string[]) => Object.fromEntries(xs.map((v) => [v, human(v)]));

/**
 * Designed (composed) sections: the layout is stored as JSON (edited only by the AI agent),
 * and every piece of text, link and photo is an editable "content" row keyed by node id.
 */
export function composedFields(prefix: string): AcfField[] {
  const c = `${prefix}_content`;
  return [
    { key: `${prefix}_name`, label: "Section name", name: "name", type: "text", wrapper: { width: "50", class: "", id: "" } },
    { key: `${prefix}_role`, label: "Role", name: "role", type: "select", choices: choices(SECTION_ROLES), wrapper: hidden },
    { key: `${prefix}_container`, label: "Width", name: "container", type: "select", choices: choices(CONTAINER_KINDS), wrapper: hidden },
    { key: `${prefix}_pad`, label: "Padding", name: "pad", type: "select", choices: choices(SPACE), wrapper: hidden },
    { key: `${prefix}_nodes_json`, label: "Layout (managed by ACF Builder)", name: "nodes_json", type: "textarea", wrapper: hidden, instructions: "Layout structure — changed only through the ACF Builder design agent." },
    {
      key: c,
      label: "Content",
      name: "content",
      type: "repeater",
      layout: "block",
      min: 0,
      max: 0,
      button_label: "Add",
      instructions: "Edit the words, links and photos of this designed section. The layout stays as approved.",
      sub_fields: [
        { key: `${c}_node`, label: "Node", name: "node", type: "text", wrapper: hidden },
        { key: `${c}_kind`, label: "Element", name: "kind", type: "text", readonly: 1, wrapper: { width: "20", class: "", id: "" } },
        { key: `${c}_text`, label: "Text", name: "text", type: "textarea", rows: 2, new_lines: "", wrapper: { width: "80", class: "", id: "" } },
        { key: `${c}_items`, label: "Items (one per line)", name: "items", type: "textarea", rows: 3, new_lines: "", conditional_logic: 0 },
        { key: `${c}_url`, label: "Link", name: "url", type: "text", instructions: "Page like /contact, or a full URL, tel: or mailto: link." },
        { key: `${c}_image`, label: "Photo", name: "image", type: "image", return_format: "id", preview_size: "medium", library: "all" },
        { key: `${c}_image_query`, label: "Photo — placeholder text", name: "image_query", type: "text" },
      ],
    },
  ];
}

const MODIFIED = 1764000000; // stable timestamp so regenerated JSON doesn't churn

function sectionMetaFields(type: SectionType, prefix: string): AcfField[] {
  return [
    { key: `${prefix}_section_id`, label: "Section ID", name: "section_id", type: "text", wrapper: { width: "", class: "acfb-hidden", id: "" }, instructions: "Internal — used for comments and QA." },
    { key: `${prefix}_variant`, label: "Layout", name: "variant", type: "select", choices: Object.fromEntries(SECTION_VARIANTS[type].map((v) => [v, human(v)])), wrapper: { width: "50", class: "", id: "" } },
    { key: `${prefix}_background`, label: "Background", name: "background", type: "select", choices: Object.fromEntries(BACKGROUNDS.map((v) => [v, human(v)])), wrapper: { width: "50", class: "", id: "" } },
  ];
}

export function pageSectionsGroup() {
  const layouts: Record<string, unknown> = {};
  for (const type of PAGE_SECTION_TYPES) {
    const prefix = `field_acfb_${type}`;
    layouts[`layout_acfb_${type}`] = {
      key: `layout_acfb_${type}`,
      name: type,
      label: SECTION_LABELS[type],
      display: "block",
      sub_fields: [...sectionMetaFields(type, prefix), ...(type === "composed" ? composedFields(prefix) : fieldsFor(toJson(SECTION_FIELDS[type]), prefix))],
      min: "",
      max: "",
    };
  }
  return {
    key: "group_acfb_page_sections",
    title: "Page sections",
    fields: [{ key: "field_acfb_page_sections", label: "Page sections", name: "page_sections", type: "flexible_content", layouts, button_label: "Add section" }],
    location: [[{ param: "post_type", operator: "==", value: "page" }]],
    menu_order: 0,
    position: "acf_after_title",
    style: "seamless",
    label_placement: "top",
    hide_on_screen: ["the_content", "excerpt", "discussion", "comments", "format", "featured_image", "categories", "tags", "send-trackbacks"],
    active: true,
    show_in_rest: 0,
    modified: MODIFIED,
  };
}

export function themeOptionsGroup() {
  const header = [
    ...sectionMetaFields("header", "field_acfb_header"),
    { key: "field_acfb_header_logo", label: "Logo", name: "logo", type: "image", return_format: "id", preview_size: "medium", library: "all" },
    ...fieldsFor(toJson(SECTION_FIELDS.header), "field_acfb_header"),
  ];
  const footer = [...sectionMetaFields("footer", "field_acfb_footer"), ...fieldsFor(toJson(SECTION_FIELDS.footer), "field_acfb_footer")];
  return {
    key: "group_acfb_theme_options",
    title: "Theme options",
    fields: [
      { key: "field_acfb_tab_design", label: "Design", name: "", type: "tab", placement: "top" },
      { key: "field_acfb_design", label: "Design tokens", name: "acfb_design", type: "group", layout: "block", sub_fields: fieldsFor(toJson(Tokens), "field_acfb_design") },
      { key: "field_acfb_tab_header", label: "Header", name: "", type: "tab", placement: "top" },
      { key: "field_acfb_header", label: "Header", name: "acfb_header", type: "group", layout: "block", sub_fields: header },
      { key: "field_acfb_tab_footer", label: "Footer", name: "", type: "tab", placement: "top" },
      { key: "field_acfb_footer", label: "Footer", name: "acfb_footer", type: "group", layout: "block", sub_fields: footer },
    ],
    location: [[{ param: "options_page", operator: "==", value: "acfb-theme-options" }]],
    menu_order: 0,
    position: "normal",
    style: "default",
    label_placement: "top",
    active: true,
    show_in_rest: 0,
    modified: MODIFIED,
  };
}
