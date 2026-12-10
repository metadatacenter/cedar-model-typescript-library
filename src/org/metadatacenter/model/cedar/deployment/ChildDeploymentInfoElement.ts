import { finishModel, ModelDrafts } from '../ModelCopies';
import { NullableNumber } from '../types/basic-types/NullableNumber';
import { AbstractChildDeploymentInfo } from './AbstractChildDeploymentInfo';
import { AbstractDynamicChildDeploymentInfo } from './AbstractDynamicChildDeploymentInfo';

/**
 * What a parent decides about an element it holds: the labels it overrides, the
 * property IRI it assigns, and how many instances of it the parent allows.
 *
 * The cardinality repeats what `ChildDeploymentInfo` holds for a field, which is
 * the price of keeping `continuePreviousLine` off an element — that setting sits
 * on `AbstractFieldChildDeploymentInfo`, and an element child descends from the
 * dynamic child directly so it cannot reach it.
 */
export class ChildDeploymentInfoElement extends AbstractDynamicChildDeploymentInfo {
  private _multiInstance: boolean = false;
  private _minItems: NullableNumber = null;
  private _maxItems: NullableNumber = null;

  public static empty(): ChildDeploymentInfoElement {
    return finishModel(ModelDrafts.create(() => new ChildDeploymentInfoElement('')));
  }

  constructor(name: string) {
    super(name);

    if (new.target === ChildDeploymentInfoElement) return finishModel(this);
  }

  get multiInstance(): boolean {
    return this._multiInstance;
  }

  set multiInstance(value: boolean) {
    this._multiInstance = value;
  }

  /**
   * The lower bound this child holds.
   *
   * Both writers state the lower bound of every repeated child, zero included, so a repeated child
   * built without one holds zero and reads back equal to the child that was built. A child that does
   * not repeat holds what it was given.
   */
  override get minItems(): NullableNumber {
    if (this._multiInstance && this._minItems === null) {
      return AbstractChildDeploymentInfo.defaultMinItems;
    }
    return this._minItems;
  }

  set minItems(value: NullableNumber) {
    this._minItems = value;
  }

  override get maxItems(): NullableNumber {
    return this._maxItems;
  }

  set maxItems(value: NullableNumber) {
    this._maxItems = value;
  }

  isMultiInAnyWay(): boolean {
    return this._multiInstance;
  }
}
