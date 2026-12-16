import { AbstractArtifact } from './AbstractArtifact';
import { FieldValuePolicy } from '../../policy/FieldValuePolicy';
import { SchemaValuePolicy } from '../../policy/SchemaValuePolicy';
import { ValidationFinding, ValidationPolicy, ValidationSummary } from '../../policy/ValidationPolicy';
import { Template } from './template/Template';
import { TemplateElement } from './element/TemplateElement';
import { TemplateField } from './field/TemplateField';
import { ValueConstraint } from './value-constraint/ValueConstraint';
import { ValueConstraintRules } from './value-constraint/ValueConstraintRules';
import { validationFieldSchema } from './util/validationFieldSchema';
import { AbstractDynamicChildDeploymentInfo } from './deployment/AbstractDynamicChildDeploymentInfo';

/** Template consistency after structural parsing; preserves unknown semantic verification. */
export class TemplateValueValidator {
  static validate(artifact: AbstractArtifact): ValidationSummary {
    if (artifact instanceof ValueConstraint) {
      const findings: ValidationFinding[] = [];
      try {
        ValueConstraintRules.assertValid(artifact.rules);
      } catch (error) {
        findings.push(
          ValidationPolicy.finding('templateConstraint', '/_valueConstraints', error instanceof Error ? error.message : String(error)),
        );
      }
      if (findings.length === 0) {
        if (artifact.rules.datatype.isText()) {
          const vc: Record<string, unknown> = {};
          if (artifact.rules.minLength !== null) vc.minLength = artifact.rules.minLength;
          if (artifact.rules.maxLength !== null) vc.maxLength = artifact.rules.maxLength;
          if (artifact.rules.regex !== null) vc.regex = artifact.rules.regex;
          findings.push(...FieldValuePolicy.validateConfiguration({ _ui: { inputType: 'textfield' }, _valueConstraints: vc }));
        } else if (artifact.rules.datatype.isNumeric()) {
          const vc: Record<string, unknown> = { numberType: artifact.rules.datatype.getValue() };
          if (artifact.rules.minValue !== null) vc.minValue = artifact.rules.minValue;
          if (artifact.rules.maxValue !== null) vc.maxValue = artifact.rules.maxValue;
          if (artifact.rules.decimalPlaces !== null) vc.decimalPlace = artifact.rules.decimalPlaces;
          findings.push(...FieldValuePolicy.validateConfiguration({ _ui: { inputType: 'numeric' }, _valueConstraints: vc }));
        }
      }
      return ValidationPolicy.summarize(findings, 'template');
    }
    if (artifact instanceof Template || artifact instanceof TemplateElement || artifact instanceof TemplateField) {
      const findings: ValidationFinding[] = [];
      this.visitModel(artifact, '', findings);
      return ValidationPolicy.summarize(findings, 'template');
    }
    return ValidationPolicy.summarize(
      [ValidationPolicy.finding('valueShape', '', 'Expected a template, element, field or value-constraint definition.')],
      'template',
    );
  }

  private static visitModel(artifact: AbstractArtifact, path: string, findings: ValidationFinding[]): void {
    if (artifact instanceof TemplateField) {
      if (artifact.isUnresolvedValueConstraint()) {
        findings.push(
          ValidationPolicy.finding(
            'templateConstraint',
            `${path}/_valueConstraintRef`,
            `Bound field references unresolved value constraint (${artifact.valueConstraintRef?.key() ?? ''}).`,
          ),
        );
        return;
      }
      SchemaValuePolicy.visit(validationFieldSchema(artifact, true), path, findings);
    } else if (artifact instanceof Template || artifact instanceof TemplateElement) {
      for (const name of artifact.getChildrenInfo().getChildrenNames()) {
        const info = artifact.getChildInfo(name),
          child = artifact.getChild(name);
        let at = ValidationPolicy.child(path + '/properties', name);
        if (info?.isMultiInAnyWay()) {
          if (
            info instanceof AbstractDynamicChildDeploymentInfo &&
            info.minItems != null &&
            info.maxItems != null &&
            info.minItems > info.maxItems
          )
            findings.push(ValidationPolicy.finding('templateConstraint', at + '/maxItems', 'Minimum occurrence count exceeds maximum.'));
          at += '/items';
        }
        if (child) this.visitModel(child, at, findings);
      }
    }
  }

  /** Also accepts retained imported definitions so their defaults can be corrected. */
  static validateSource(source: unknown): ValidationSummary {
    const findings: ValidationFinding[] = [];
    SchemaValuePolicy.visit(source, '', findings);
    return ValidationPolicy.summarize(findings, 'template');
  }
}
