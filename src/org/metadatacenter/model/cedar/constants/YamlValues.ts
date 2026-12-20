export class YamlValues {
  static id: string = 'id';
  static value: string = 'value';
  static iri: string = 'iri';
  static string: string = 'string';

  static Controlled = class {
    static class: string = 'class';
    static ontology: string = 'ontology';
    static valueSet: string = 'valueSet';
    static branch: string = 'branch';
    // The two composition operators of a standalone coded value constraint. A reference names an exact
    // published revision of another definition. An intersection admits only the terms every one of its
    // operands admits.
    static reference: string = 'reference';
    static intersection: string = 'intersection';
  };
}
