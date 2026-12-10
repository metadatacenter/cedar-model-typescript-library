import { finishModel, isDraftConstruction, ModelCopies, ModelDrafts } from '../ModelCopies';
import { NullableNumber } from '../types/basic-types/NullableNumber';
import { AbstractChildDeploymentInfo } from './AbstractChildDeploymentInfo';
import { AbstractFieldChildDeploymentInfo } from './AbstractFieldChildDeploymentInfo';

export class ChildDeploymentInfo extends AbstractFieldChildDeploymentInfo {
  protected _multiInstance: boolean = false;
  protected _minItems: NullableNumber = null;
  protected _maxItems: NullableNumber = null;
  protected _standalone: boolean = false;

  private static EMPTY: ChildDeploymentInfo | null = null;
  private static STANDALONE: ChildDeploymentInfo | null = null;

  public static empty(): ChildDeploymentInfo {
    if (isDraftConstruction()) {
      return new ChildDeploymentInfo('');
    }
    if (ChildDeploymentInfo.EMPTY === null) {
      ChildDeploymentInfo.EMPTY = ModelCopies.snapshot(ModelDrafts.create(() => new ChildDeploymentInfo('')));
    }
    return ChildDeploymentInfo.EMPTY;
  }

  public static standalone(): ChildDeploymentInfo {
    if (isDraftConstruction()) {
      const info: ChildDeploymentInfo = new ChildDeploymentInfo('');
      info._standalone = true;
      return info;
    }
    if (ChildDeploymentInfo.STANDALONE === null) {
      const info: ChildDeploymentInfo = ModelDrafts.create(() => new ChildDeploymentInfo(''));
      info._standalone = true;
      ChildDeploymentInfo.STANDALONE = ModelCopies.snapshot(info);
    }
    return ChildDeploymentInfo.STANDALONE;
  }

  constructor(name: string) {
    super(name);

    if (new.target === ChildDeploymentInfo) return finishModel(this);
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
  get minItems(): NullableNumber {
    if (this._multiInstance && this._minItems === null) {
      return AbstractChildDeploymentInfo.defaultMinItems;
    }
    return this._minItems;
  }

  set minItems(value: NullableNumber) {
    this._minItems = value;
  }

  get maxItems(): NullableNumber {
    return this._maxItems;
  }

  set maxItems(value: NullableNumber) {
    this._maxItems = value;
  }

  isMultiInAnyWay(): boolean {
    return this._multiInstance;
  }

  isStandalone(): boolean {
    return this._standalone;
  }
}
