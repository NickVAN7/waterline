from typing import ClassVar

from polyfactory import Use

from app.enums import SavedFilterList
from app.models.saved_filter import SavedFilter
from tests.factories import BaseFactory


class SavedFilterFactory(BaseFactory[SavedFilter]):
    """A saved filter of the tasks list (a test that needs another list sets `list`)."""

    __model__ = SavedFilter
    __set_as_default_factory_for_type__: ClassVar[bool] = True

    list = SavedFilterList.TASKS
    name = Use(lambda: f"Filter {BaseFactory.__faker__.unique.random_int(1, 99_999)}")
    query = "status=todo"
