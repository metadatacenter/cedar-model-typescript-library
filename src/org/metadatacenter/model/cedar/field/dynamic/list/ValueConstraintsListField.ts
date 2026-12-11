import { finishModel } from '../../../ModelCopies';
import { ValueConstraintsLiteralField } from '../../ValueConstraintsLiteralField';
import { ListOption } from './ListOption';

export class ValueConstraintsListField extends ValueConstraintsLiteralField {
  public readonly literals: ReadonlyArray<ListOption> = [];

  public constructor() {
    super();

    if (new.target === ValueConstraintsListField) return finishModel(this);
  }
}
